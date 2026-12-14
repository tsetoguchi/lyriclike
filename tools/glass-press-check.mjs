// Checks the phone's glass buttons under a finger in a real browser, WebKit
// by default as it is what the iPhone runs, signed in with a made-up account
// (every /api answer is made up here, so nothing real is read or saved).
// Each button is pressed, held and let go, and its size and light are read
// every frame, then held to what iPhone glass did in the owner's screen
// recordings (Notes, the Claude app, Instagram), measured frame by frame:
//   1. Pressed, it grows to within 10% of iPhone glass's size, as fast as
//      the iPhone's pills (117-130ms to full size, give or take 10%).
//   2. Let go, it springs back past rest, within 5 points of Notes' 4.1%,
//      and settles in Notes' 244ms, give or take 10%.
//   3. A second tap right after the first doesn't make it jump: no frame
//      moves it further than a plain press does.
//   4. Its light comes on while held and goes off after.
//   5. Under Reduce Motion nothing changes size, and the light still shows.
// A held switch's name is checked to grow in on the same spring.
// Frames in a headless browser come unevenly, so a time can be off by a
// frame; a phone recording is the final check.
//
//   node tools/glass-press-check.mjs [--url https://lyriclike.com/] [--root .] [--engine webkit|chromium] [--slow 4]
//
// --root serves the site's own files from that folder (serve-from-root.mjs).
// --slow slows the CPU that many times (Chromium only) and counts frames
// that took longer than 25ms, to compare a branch with main.
//
// Needs playwright-core and a browser Playwright has installed. Point
// PLAYWRIGHT_CORE at the package folder if it isn't installed here.
import { pathToFileURL } from 'node:url';
import { serveFromRoot } from './serve-from-root.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const siteUrl = option('--url', 'https://lyriclike.com/');
const engine = option('--engine', 'webkit');
const root = option('--root', null);
const slow = Number(option('--slow', '1'));

// What the recordings measured.
const IPHONE = {
  pressMs: [117, 130],
  grow: { icon: 1.23, word: 1.16, item: 1.06 },
  settleMs: 244,
  overshootPct: 4.1,
};
const WITHIN = 0.1;
const OVERSHOOT_POINTS = 5;
const SLOW_FRAME_MS = 25;
const HOLD_MS = 300; // under the 350ms hold, so no peek or name comes up
const AFTER_MS = 500;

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

const NOW = Date.now();
const PAGE = {
  id: 'p1', title: 'App Features', body: 'Key\nX = Complete\n\n1. Sorting rhymes\n2. Synonyms\n',
  revision: 1, updated_at: NOW, created_at: NOW, share_count: 0, owner_name: 'Tester', role: 'owner', live: false,
};
const ACCOUNT = {
  id: 'u1', email: 'tester@example.com', name: 'Tester', avatar_url: null, has_password: true, providers: [],
  can_share: true, page_count: 1, page_limit: 5, people_limit: 3, limits_enforced: false,
  invite_pages_per_friend: 2, extension_script_url: null, reminders_on: false,
};

async function answerApi(route, path, method) {
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  if (path === '/api/me') return json(ACCOUNT);
  if (path === '/api/me/invite') {
    return json({ url: 'https://lyriclike.com/?invite=abc123', friends_joined: 0, max_friends: 5, pages_per_friend: 2 });
  }
  if (path === '/api/lyrics') return json([{ id: PAGE.id, title: PAGE.title, updated_at: NOW, created_at: NOW, is_empty: 0, share_count: 0 }]);
  if (path === `/api/lyrics/${PAGE.id}`) return json(PAGE);
  return json({});
}

// Runs in the page: presses a button with a made-up finger as press-state.js
// hears one, and reads every frame's scale (and its light, and a second
// part's scale) until the steps are done. Times are from the first press.
async function pressInPage({ selector, light, also, steps }) {
  const el = document.querySelector(selector);
  const box = el.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const target = document.elementFromPoint(x, y) || el;
  const scaleOf = node => {
    const value = node && getComputedStyle(node).scale;
    return !value || value === 'none' ? 1 : parseFloat(value);
  };
  const frames = [];
  let running = true;
  const tick = () => {
    if (!running) return;
    frames.push({
      t: performance.now(),
      scale: scaleOf(el),
      lit: light ? parseFloat(getComputedStyle(el, light).opacity) : null,
      also: also ? scaleOf(document.querySelector(also)) : null,
    });
    requestAnimationFrame(tick);
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const finger = type => target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 1, isPrimary: true, clientX: x, clientY: y,
  }));
  requestAnimationFrame(tick);
  await wait(100);
  const marks = [];
  for (const [type, after] of steps) {
    finger(type);
    marks.push({ type, t: performance.now() });
    await wait(after);
  }
  running = false;
  const t0 = marks[0].t;
  return {
    size: box.width,
    marks: marks.map(mark => ({ ...mark, t: mark.t - t0 })),
    frames: frames.map(frame => ({ ...frame, t: frame.t - t0 })),
  };
}

function near(value, target) {
  return Math.abs(value - target) <= target * WITHIN;
}

function slowFrames(run) {
  return run.frames.slice(1).filter((frame, i) => frame.t - run.frames[i].t > SLOW_FRAME_MS).length;
}

// The fastest it moved, in px of the button's width per 60th of a second:
// a late frame shows a bigger step without the button moving any faster.
function biggestStep(run) {
  const steps = run.frames.slice(1).map((frame, i) => {
    const gap = frame.t - run.frames[i].t;
    return (Math.abs(frame.scale - run.frames[i].scale) * run.size * (1000 / 60)) / gap;
  });
  return Math.max(0, ...steps);
}

// When a value read each frame crossed a line, between the two frames on
// either side of it: frames come unevenly, so the next frame can be 30ms on.
function crossing(before, after, gap) {
  const [a, b] = [gap(before), gap(after)];
  return before.t + ((after.t - before.t) * a) / (a - b);
}

// One press, held and let go: its peak, how fast it got there (95% of the
// way), how far past rest it sprang back, and when it settled (within 2% of
// its travel for good, as the recordings were fitted).
function readPress(run, grow) {
  const [down, up] = run.marks;
  const travel = grow - 1;
  const held = run.frames.filter(f => f.t >= 0 && f.t < up.t);
  const after = run.frames.filter(f => f.t >= up.t);
  const peak = Math.max(...held.map(f => f.scale));
  const toGo = f => 0.95 * travel - (f.scale - 1);
  const reached = held.findIndex(f => toGo(f) <= 0);
  const outside = f => Math.abs(f.scale - 1) - 0.02 * travel;
  const lastOut = after.findLastIndex(f => outside(f) > 0);
  return {
    peak,
    pressMs: reached < 0 ? Infinity : (reached ? crossing(held[reached - 1], held[reached], toGo) : held[0].t) - down.t,
    overshootPct: ((1 - Math.min(...after.map(f => f.scale))) / travel) * 100,
    settleMs: lastOut < 0 ? 0 : (after[lastOut + 1] ? crossing(after[lastOut], after[lastOut + 1], outside) - up.t : Infinity),
    end: after.at(-1).scale,
    litHeld: held.at(-1).lit,
    litAfter: after.at(-1).lit,
    alsoPeak: Math.max(...held.map(f => f.also ?? 1)),
  };
}

const { [engine]: browserType } = await loadPlaywright();
// Chromium draws the glass's blur only on a GPU.
const GPU = ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
const browser = await browserType.launch({ headless: true, args: engine === 'chromium' ? GPU : [] });

// Two glass buttons an extension marks, as the versions screens do.
function addExtensionButtons() {
  for (const [kind, top] of [['icon', 200], ['word', 260]]) {
    const button = document.createElement('button');
    button.id = `ext-${kind}`;
    button.setAttribute('data-glass-press', kind);
    button.textContent = kind;
    button.style.cssText = `position: fixed; left: 150px; top: ${top}px; width: 100px; height: 44px; border-radius: 22px; z-index: 9999`;
    document.body.append(button);
  }
}

async function openPage(reducedMotion) {
  const context = await browser.newContext({
    viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true, reducedMotion,
  });
  await context.addInitScript(() => localStorage.setItem('sample_seen', '1'));
  const origin = new URL(siteUrl).origin;
  if (root) await serveFromRoot(context, siteUrl, root);
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return answerApi(route, url.pathname, route.request().method());
    return route.fallback();
  });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', error => {
    if (!/ResizeObserver loop/.test(error.message)) page.errors.push(error.message);
  });
  await page.goto(siteUrl, { waitUntil: 'load' });
  await page.waitForFunction(() => window.siteExtensions && document.body.classList.contains('signed-in'));
  await page.waitForTimeout(2000);
  await page.evaluate(addExtensionButtons);
  if (slow > 1 && engine === 'chromium') {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  }
  return page;
}

// The phone's glass buttons, the light each lights, and the iPhone glass
// each is held to. On the rhymes screen only the X shows. The extension's
// two are marked as the versions screens mark theirs (made below).
const BUTTONS = [
  { name: 'the rhymes chip', selector: '#rhymes-chip', light: '::before', kind: 'word', token: '--glass-grow-word' },
  { name: 'Invite', selector: '#invite-btn-panel', light: '::before', kind: 'word', token: '--glass-grow-word' },
  { name: 'Share', selector: '#share-btn-phone', light: '::before', kind: 'icon', token: '--glass-grow-icon' },
  { name: 'a bar switch', selector: '#syllable-toggle', light: '::after', kind: 'item', token: '--glass-grow-item', also: '#bar-switches' },
  { name: 'a bar place', selector: '.bar-places > .toggle-btn', light: '::after', kind: 'item', token: '--glass-grow-item', also: '#bar-places' },
  { name: 'an extension\'s glass circle', selector: '#ext-icon', light: '::before', kind: 'icon', token: '--glass-grow-icon' },
  { name: 'an extension\'s glass word', selector: '#ext-word', light: '::before', kind: 'word', token: '--glass-grow-word' },
  { name: 'the rhymes X', selector: '#rhymes-close-btn', light: '::before', kind: 'icon', token: '--glass-grow-icon', rhymes: true },
];

const tokenOf = (page, name) => page.evaluate(n => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n)), name);
const shown = (page, selector) => page.evaluate(s => {
  const el = document.querySelector(s);
  return Boolean(el && el.checkVisibility());
}, selector);

console.log(`${engine} at ${siteUrl}${root ? ` from ${root}` : ''}${slow > 1 ? `, CPU ${slow}x slower` : ''}`);
const page = await openPage('no-preference');
const grow = await tokenOf(page, '--glass-grow-bar');
const slowBy = [];
for (const button of BUTTONS) {
  if (button.rhymes) await page.evaluate(() => window.switchMobileTab('rhymes'));
  await page.waitForTimeout(600);
  if (!(await shown(page, button.selector))) {
    check(false, `${button.name} shows`);
    continue;
  }
  const size = await tokenOf(page, button.token);
  const press = { ...button, steps: [['pointerdown', HOLD_MS], ['pointerup', AFTER_MS]] };
  const run = await page.evaluate(pressInPage, press);
  slowBy.push([button.name, slowFrames(run)]);
  const read = readPress(run, size);
  const iphone = IPHONE.grow[button.kind];
  check(near(read.peak, iphone), `${button.name} grows to ${read.peak.toFixed(3)} (iPhone ${iphone})`);
  check(read.pressMs >= IPHONE.pressMs[0] * (1 - WITHIN) && read.pressMs <= IPHONE.pressMs[1] * (1 + WITHIN),
    `${button.name} is full size in ${Math.round(read.pressMs)}ms (iPhone ${IPHONE.pressMs.join('-')}ms)`);
  check(Math.abs(read.overshootPct - IPHONE.overshootPct) <= OVERSHOOT_POINTS,
    `${button.name} springs ${read.overshootPct.toFixed(1)}% past rest (Notes ${IPHONE.overshootPct}%)`);
  check(near(read.settleMs, IPHONE.settleMs) && Math.abs(read.end - 1) < 0.001,
    `${button.name} settles in ${Math.round(read.settleMs)}ms (Notes ${IPHONE.settleMs}ms)`);
  check(read.litHeld === 1 && read.litAfter === 0, `${button.name} lights up while held (${read.litHeld} then ${read.litAfter})`);
  if (button.also) {
    check(Math.abs(read.alsoPeak - grow) < 0.002, `${button.name}'s pill swells to ${read.alsoPeak.toFixed(3)}`);
  }
  // A second tap 40ms after a quick first one.
  const twice = await page.evaluate(pressInPage, {
    ...button, steps: [['pointerdown', 60], ['pointerup', 40], ['pointerdown', HOLD_MS], ['pointerup', AFTER_MS]],
  });
  slowBy.push([`${button.name}, twice`, slowFrames(twice)]);
  check(biggestStep(twice) <= biggestStep(run) + 0.5,
    `${button.name}, tapped twice, never jumps (${biggestStep(twice).toFixed(1)}px a frame at most, one press ${biggestStep(run).toFixed(1)}px)`);
}

// A held switch's name grows up out of it on the reshape spring.
await page.evaluate(() => window.switchMobileTab('lyrics'));
await page.waitForTimeout(600);
const named = await page.evaluate(pressInPage, {
  selector: '#syllable-toggle', also: '#switch-name', steps: [['pointerdown', 800], ['pointerup', 300]],
});
slowBy.push(['a held switch\'s name', slowFrames(named)]);
const nameFrames = named.frames.filter(f => f.t > 350 && f.t < named.marks[1].t);
const nameFrom = await tokenOf(page, '--glass-grow-from');
check(nameFrames.length && Math.min(...nameFrames.map(f => f.also)) < nameFrom + 0.15 && Math.max(...nameFrames.map(f => f.also)) > 1.01,
  `a held switch's name grows in from ${nameFrom} and springs past full size`);
check(page.errors.length === 0, `no page errors${page.errors.length ? ` (${page.errors.join(' | ')})` : ''}`);
if (slow > 1) {
  const where = slowBy.filter(([, count]) => count).map(([name, count]) => `${name} ${count}`);
  const total = slowBy.reduce((sum, [, count]) => sum + count, 0);
  console.log(`slow frames (over ${SLOW_FRAME_MS}ms): ${total}${where.length ? ` (${where.join(', ')})` : ''}`);
}

// Reduce Motion: the light, no growing.
const still = await openPage('reduce');
for (const button of BUTTONS) {
  if (button.rhymes) await still.evaluate(() => window.switchMobileTab('rhymes'));
  await still.waitForTimeout(600);
  if (!(await shown(still, button.selector))) continue;
  const run = await still.evaluate(pressInPage, { ...button, steps: [['pointerdown', HOLD_MS], ['pointerup', AFTER_MS]] });
  const scales = run.frames.flatMap(f => [f.scale, f.also ?? 1]);
  const held = run.frames.filter(f => f.t < run.marks[1].t).at(-1);
  check(scales.every(scale => scale === 1) && held.lit === 1,
    `${button.name} under Reduce Motion: no size change, lit while held`);
}

await browser.close();
process.exit(failures.length ? 1 : 0);
