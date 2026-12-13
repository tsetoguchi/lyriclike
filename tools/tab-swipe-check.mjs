// Checks the phone's swipe between the lyrics and the rhymes in a real
// browser, WebKit by default as it is what the iPhone runs. It samples where
// the rhymes show on every frame and fails when:
//   - they hold still while the finger moves (they used to wait for the
//     finger to lift, then fade in)
//   - any frame moves against the swipe, during the drag or the settle
//   - a swipe past half doesn't switch, or a short slow one does
//   - the arrival fade plays again after the slide, or a class or inline
//     move is left behind
// The touches are made up in the page, at one move a frame.
//
//   node tools/tab-swipe-check.mjs [--url http://localhost:8788/] [--engine webkit|chromium]
//   node tools/tab-swipe-check.mjs --url https://lyriclike.com/ --root .
//
// --root serves the site's own files from that folder in place of the
// network, so a branch can be checked with no server running.
// Needs playwright-core and a browser Playwright has installed. Point
// PLAYWRIGHT_CORE at the package folder if it isn't installed here.
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const siteUrl = option('--url', 'http://localhost:8788/');
const engine = option('--engine', 'webkit');
const root = option('--root', null);
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain',
};

// Answers the site's own requests from files under root; anything not there
// (the API, sign-in) goes on to the network.
async function serveFromRoot(route) {
  const { pathname } = new URL(route.request().url());
  const path = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  try {
    const body = await readFile(join(resolve(root), decodeURIComponent(path)));
    await route.fulfill({ body, contentType: TYPES[extname(path)] || 'application/octet-stream' });
  } catch {
    await route.continue();
  }
}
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

// Runs in the page: one drag from fromX to toX over `steps` frames, then a
// release, sampling the rhymes' left edge each frame until it has settled.
function playSwipe({ fromX, toX, steps }) {
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const main = document.querySelector('.main');
  const rhymes = document.getElementById('rhymes-panel');
  const target = document.getElementById('lyrics').closest('.main').contains(document.activeElement)
    ? document.activeElement : document.getElementById('lyrics');
  const startTab = main.classList.contains('show-rhymes') ? 'rhymes' : 'lyrics';
  const from = startTab === 'rhymes' ? rhymes : document.getElementById('lyrics');
  const leftNow = () => {
    const style = getComputedStyle(rhymes);
    if (style.display === 'none') return null;
    return Math.round(rhymes.getBoundingClientRect().left * 10) / 10;
  };
  const fire = (type, x) => {
    const touch = { clientX: x, clientY: 420, identifier: 1, target: from };
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [touch] });
    Object.defineProperty(event, 'changedTouches', { value: [touch] });
    from.dispatchEvent(event);
  };
  return (async () => {
    void target;
    const during = [];
    const after = [];
    fire('touchstart', fromX);
    for (let i = 1; i <= steps; i++) {
      await frame();
      fire('touchmove', fromX + ((toX - fromX) * i) / steps);
      await frame();
      during.push(leftNow());
    }
    fire('touchend', toX);
    for (let i = 0; i < 40; i++) {
      await frame();
      after.push(leftNow());
    }
    await wait(100);
    const endTab = main.classList.contains('show-rhymes') ? 'rhymes' : 'lyrics';
    const shown = endTab === 'rhymes' ? rhymes : document.querySelector('.lyrics-panel');
    return {
      startTab, endTab, during, after,
      opacityAfter: Number(getComputedStyle(shown).opacity),
      leftover: ['is-tab-swiping', 'is-tab-settling'].filter(name => main.classList.contains(name)
        || document.body.classList.contains(name)),
      inline: [rhymes.style.transform, document.querySelector('.lyrics-panel').style.transform].join(''),
      width: main.offsetWidth,
    };
  })();
}

// Frames where xs moves against direction (-1 opening: left edge falls).
function backwardSteps(xs, direction) {
  const steps = [];
  const seen = xs.filter(x => x !== null);
  for (let i = 1; i < seen.length; i++) {
    if ((seen[i] - seen[i - 1]) * direction < -TOLERANCE_PX) steps.push(`${seen[i - 1]} -> ${seen[i]}`);
  }
  return steps;
}

function stillFrames(xs) {
  let still = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] === null || xs[i] === xs[i - 1]) still++;
  return still;
}

const playwright = await loadPlaywright();
const browserType = playwright[engine];
const browser = await browserType.launch();
const context = await browser.newContext({ ...playwright.devices['iPhone 15 Pro'] });
await context.route(/google-analytics|googletagmanager|cloudflareinsights/, route => route.abort());
if (root) await context.route(`${new URL(siteUrl).origin}/**`, serveFromRoot);
const page = await context.newPage();
console.log(`${engine} at ${siteUrl}${root ? ` from ${resolve(root)}` : ''}`);
await page.goto(siteUrl, { waitUntil: 'networkidle' });
await page.tap('#lyrics');
await page.keyboard.type('the city burns so bright');
await page.locator('#lyrics').blur();
await page.waitForTimeout(2000);

const open = await page.evaluate(playSwipe, { fromX: 340, toX: 60, steps: 10 });
check(open.startTab === 'lyrics' && open.endTab === 'rhymes', `a long swipe left opens the rhymes (${open.startTab} -> ${open.endTab})`);
check(stillFrames(open.during) === 0, `the rhymes move on every finger frame (${open.during.join(' ')})`);
check(backwardSteps([...open.during, ...open.after], -1).length === 0, 'no frame steps back, through the settle');
check(open.after.at(-1) === 0, `they settle fully open (left ${open.after.at(-1)})`);
check(open.opacityAfter === 1, `no fade plays after the slide (opacity ${open.opacityAfter})`);
check(open.leftover.length === 0 && open.inline === '', `nothing left behind (${open.leftover.join(',')}${open.inline})`);

const close = await page.evaluate(playSwipe, { fromX: 40, toX: 330, steps: 10 });
check(close.endTab === 'lyrics', `a long swipe right goes back to the lyrics (${close.startTab} -> ${close.endTab})`);
check(stillFrames(close.during) === 0, `the rhymes follow the finger off (${close.during.join(' ')})`);
check(backwardSteps([...close.during, ...close.after], 1).length === 0, 'no frame steps back going off');
check(close.opacityAfter === 1, `the lyrics show at once, no fade (opacity ${close.opacityAfter})`);

const short = await page.evaluate(playSwipe, { fromX: 300, toX: 200, steps: 20 });
check(short.endTab === 'lyrics', `a short slow swipe springs back (${short.startTab} -> ${short.endTab})`);
check(short.after.filter(x => x !== null).at(-1) === undefined || short.after.at(-1) === null,
  `the rhymes go back off screen (${short.after.slice(-3).join(' ')})`);
check(short.leftover.length === 0 && short.inline === '', 'nothing left behind after springing back');

await browser.close();
console.log(failures.length ? `\n${failures.length} failed` : '\nall passed');
process.exit(failures.length ? 1 : 0);
