// Checks the phone's swipe between the lyrics and the rhymes in a real
// browser, WebKit by default as it is what the iPhone runs. Touches land on
// whatever is really under the finger (elementFromPoint), one move a frame,
// and it samples where the rhymes show every frame. It fails when:
//   - they hold still while the finger moves (they used to wait for the
//     finger to lift, then fade in)
//   - any frame moves against the swipe, through the drag and the spring,
//     on a slow swipe, a hard flick, or a flick back
//   - a swipe past half doesn't switch, or a short slow one does
//   - grabbed mid-spring, they move more than 1px under a still finger
//   - a swipe right while the rhymes still slide in opens the sidebar too
//   - a drag left right after the sidebar is swiped shut doesn't take the
//     rhymes at once (the shutting sidebar's scrim used to catch it)
//   - any frame of the shown screen dims as the slide comes to rest (the
//     tab switch used to fade it in from nothing: a blink), the arrival
//     fade plays again, or a class or inline
//     style is left behind
//
//   node tools/tab-swipe-check.mjs [--url http://localhost:8788/] [--engine webkit|chromium]
//   node tools/tab-swipe-check.mjs --url https://lyriclike.com/ --root .
//
// --root serves the site's own files from that folder in place of the
// network, so a branch can be checked with no server running.
//
// Needs playwright-core and a browser Playwright has installed. Point
// PLAYWRIGHT_CORE at the package folder if it isn't installed here.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serveFromRoot } from './serve-from-root.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const siteUrl = option('--url', 'http://localhost:8788/');
const engine = option('--engine', 'webkit');
const root = option('--root', null);
// Moves against the swipe smaller than this are rounding, not a jump.
const TOLERANCE_PX = 1;

async function loadPlaywright() {
  const from = process.env.PLAYWRIGHT_CORE;
  if (from) return import(pathToFileURL(`${from}/index.mjs`).href);
  return import('playwright-core');
}

const failures = [];
function check(ok, label) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures.push(label);
}

// Runs in the page. Each step is { from, to, frames } (a drag, one move a
// frame), { lift: true } (let go where the finger is), { hold: frames } (a
// still finger, touched down where it is), or { wait: ms }. Returns the
// rhymes' left edge every frame after each step, and what it ended on.
function play(steps) {
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const main = document.querySelector('.main');
  const rhymes = document.getElementById('rhymes-panel');
  const sidebar = document.getElementById('sidebar');
  const Y = 420;
  const leftNow = () => (getComputedStyle(rhymes).display === 'none'
    ? null : Math.round(rhymes.getBoundingClientRect().left * 10) / 10);
  const shownOpacity = () => {
    const shown = main.classList.contains('show-rhymes') ? rhymes : document.querySelector('.lyrics-panel');
    return Number(getComputedStyle(shown).opacity);
  };
  const tabNow = () => (main.classList.contains('show-rhymes') ? 'rhymes' : 'lyrics');
  let target = null;
  let x = 0;
  let id = 0;
  // The finger's own clock: a drag's moves are stamped a 60Hz frame apart
  // and its lift just after, however slowly the browser runs its frames,
  // so a flick reads as a flick. A still finger (a hold) keeps real time.
  const FRAME_MS = 1000 / 60;
  let clock = 0;
  let isHeld = false;
  const fire = (type, at) => {
    const touch = { clientX: x, clientY: Y, identifier: id, target };
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'timeStamp', { value: at });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [touch] });
    Object.defineProperty(event, 'changedTouches', { value: [touch] });
    target.dispatchEvent(event);
  };
  const down = at => {
    x = at;
    id += 1;
    target = document.elementFromPoint(x, Y);
    clock = performance.now();
    fire('touchstart', clock);
    return target.id ? `#${target.id}` : target.tagName.toLowerCase();
  };
  return (async () => {
    const out = [];
    for (const step of steps) {
      const lefts = [];
      const fades = [];
      let landedOn = null;
      if (step.wait) await wait(step.wait);
      if (step.to !== undefined) {
        landedOn = down(step.from);
        isHeld = false;
        for (let i = 1; i <= step.frames; i++) {
          await frame();
          x = step.from + ((step.to - step.from) * i) / step.frames;
          clock += FRAME_MS;
          fire('touchmove', clock);
          lefts.push(leftNow());
        }
      }
      if (step.hold) {
        landedOn = down(x);
        isHeld = true;
        for (let i = 0; i < step.hold; i++) {
          await frame();
          lefts.push(leftNow());
        }
      }
      if (step.lift) {
        fire('touchend', isHeld ? performance.now() : clock + FRAME_MS / 2);
        for (let i = 0; i < (step.frames || 50); i++) {
          await frame();
          lefts.push(leftNow());
          fades.push(shownOpacity());
        }
      }
      out.push({ lefts, fades, landedOn, sidebarX: Math.round(sidebar.getBoundingClientRect().left) });
    }
    await wait(150);
    const shown = tabNow() === 'rhymes' ? rhymes : document.querySelector('.lyrics-panel');
    return {
      steps: out, tab: tabNow(), width: main.offsetWidth,
      opacity: Number(getComputedStyle(shown).opacity),
      leftover: ['is-tab-swiping'].filter(name => main.classList.contains(name)
        || document.body.classList.contains(name)),
      inline: [rhymes.style.transform, document.querySelector('.lyrics-panel').style.transform].join(''),
    };
  })();
}

// Frames where xs moves against direction (-1 opening: the left edge falls).
function backwardSteps(xs, direction) {
  const seen = xs.filter(at => at !== null);
  const steps = [];
  for (let i = 1; i < seen.length; i++) {
    if ((seen[i] - seen[i - 1]) * direction < -TOLERANCE_PX) steps.push(`${seen[i - 1]} -> ${seen[i]}`);
  }
  return steps;
}

// Drag frames, after the one that took it, where the rhymes didn't move.
function stillFrames(xs) {
  let still = 0;
  for (let i = 2; i < xs.length; i++) if (xs[i] === null || xs[i] === xs[i - 1]) still++;
  return still;
}

const playwright = await loadPlaywright();
const browser = await playwright[engine].launch();
const context = await browser.newContext({ ...playwright.devices['iPhone 15'] });
await context.route(/google-analytics|googletagmanager|cloudflareinsights/, route => route.abort());
if (root) await serveFromRoot(context, siteUrl, root);
const page = await context.newPage();
console.log(`${engine} at ${siteUrl}${root ? ` from ${resolve(root)}` : ''}`);
await page.goto(siteUrl, { waitUntil: 'networkidle' });
await page.tap('#lyrics');
await page.keyboard.type('the city burns so bright');
await page.locator('#lyrics').blur();
await page.waitForTimeout(2000);

// Back on the lyrics with the sidebar shut and nothing moving.
async function reset() {
  await page.evaluate(() => {
    if (document.querySelector('.main').classList.contains('show-rhymes')) window.switchMobileTab('lyrics');
    if (window.Sidebar.isOpen()) window.Sidebar.hide();
  });
  await page.waitForTimeout(900);
}
const run = steps => page.evaluate(play, steps);
const allLefts = result => result.steps.flatMap(step => step.lefts);

{
  const r = await run([{ from: 340, to: 60, frames: 10 }, { lift: true }]);
  const drag = r.steps[0].lefts;
  check(r.tab === 'rhymes', `a slow swipe left past half opens the rhymes (on ${r.tab})`);
  check(drag[0] !== null && stillFrames(drag) === 0, `they move on every finger frame (${drag.join(' ')})`);
  check(backwardSteps(allLefts(r), -1).length === 0, 'no frame steps back, through the spring');
  check(r.steps[1].lefts.at(-1) === 0, `they settle fully open (left ${r.steps[1].lefts.at(-1)})`);
  const dips = r.steps[1].fades.filter(o => o < 1);
  check(dips.length === 0, `the rhymes never blink or fade as they come to rest (${dips.map(o => o.toFixed(2)).join(' ') || 'all 1'})`);
  check(r.leftover.length === 0 && r.inline === '', `nothing left behind (${r.leftover.join(',')}${r.inline})`);
}
{
  const r = await run([{ from: 40, to: 330, frames: 10 }, { lift: true }]);
  check(r.tab === 'lyrics', `a slow swipe right goes back to the lyrics (on ${r.tab})`);
  check(stillFrames(r.steps[0].lefts) === 0, `the rhymes follow the finger off (${r.steps[0].lefts.join(' ')})`);
  check(backwardSteps(allLefts(r), 1).length === 0, 'no frame steps back going off');
  const dips = r.steps[1].fades.filter(o => o < 1);
  check(dips.length === 0, `the lyrics never blink or fade as they come back (${dips.map(o => o.toFixed(2)).join(' ') || 'all 1'})`);
}
await reset();
{
  const r = await run([{ from: 300, to: 200, frames: 20 }, { lift: true }]);
  check(r.tab === 'lyrics', `a short slow swipe springs back (on ${r.tab})`);
  check(backwardSteps(r.steps[1].lefts, 1).length === 0, 'springing back never steps the wrong way');
  check(r.leftover.length === 0 && r.inline === '', 'nothing left behind after springing back');
}
await reset();
{
  const r = await run([{ from: 300, to: 230, frames: 3 }, { lift: true }]);
  check(r.tab === 'rhymes', `a short hard flick opens the rhymes (on ${r.tab})`);
  check(backwardSteps(allLefts(r), -1).length === 0, `the flick's spring never steps back (${allLefts(r).slice(0, 8).join(' ')})`);
}
await reset();
{
  // Out past half, then flicked back toward the right edge.
  const r = await run([{ from: 350, to: 120, frames: 10 }, { from: 120, to: 200, frames: 3 }, { lift: true }]);
  check(r.tab === 'lyrics', `a flick back keeps the lyrics (on ${r.tab})`);
  check(backwardSteps([...r.steps[1].lefts, ...r.steps[2].lefts], 1).length === 0, 'the flick back never steps the wrong way');
}
await reset();
{
  const r = await run([{ from: 340, to: 120, frames: 8 }, { lift: true, frames: 3 }, { hold: 6 }, { lift: true }]);
  const held = r.steps[2].lefts;
  const drift = Math.max(...held) - Math.min(...held);
  check(drift <= 1, `grabbed mid-spring, they hold still (${held.join(' ')})`);
  check(r.tab === 'rhymes', `let go again, they settle from there (on ${r.tab})`);
}
for (const delay of [0, 100, 200, 400, 800]) {
  await reset();
  const r = await run([
    { from: 150, to: 330, frames: 8 }, { lift: true, frames: 60 },
    { from: 370, to: 60, frames: 8 }, { lift: true, frames: 1 },
    { wait: delay }, { from: 330, to: 80, frames: 8 }, { lift: true },
  ]);
  const opened = r.steps[1].sidebarX;
  const drag = r.steps[5].lefts;
  check(opened === 0 && drag[0] !== null && stillFrames(drag) === 0 && r.tab === 'rhymes',
    `${delay}ms after the sidebar is swiped shut, a drag left takes the rhymes at once `
    + `(sidebar opened to ${opened}, shut on ${r.steps[2].landedOn}, drag landed on `
    + `${r.steps[5].landedOn}: ${drag.join(' ')})`);
}

for (const delay of [0, 100, 200, 400]) {
  await reset();
  // Swiped back while the rhymes are still sliding in: only the rhymes go,
  // the sidebar stays shut (it used to open too, as the tab hadn't switched).
  const r = await run([
    { from: 340, to: 120, frames: 8 }, { lift: true, frames: 1 },
    { wait: delay }, { from: 60, to: 330, frames: 8 }, { lift: true },
  ]);
  const opened = await page.evaluate(() => window.Sidebar.isOpen());
  check(r.tab === 'lyrics' && !opened,
    `${delay}ms after letting the rhymes go, a swipe right takes them back and leaves the sidebar shut `
    + `(on ${r.tab}, sidebar ${opened ? 'OPEN' : 'shut'} at ${r.steps[3].sidebarX})`);
}
await reset();

await browser.close();
console.log(failures.length ? `\n${failures.length} failed` : '\nall passed');
process.exit(failures.length ? 1 : 0);
