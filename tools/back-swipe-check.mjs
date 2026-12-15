// Checks the phone's Back swipes (preview-swipe.js) in a real browser,
// WebKit by default as it is what the iPhone runs, on the real versions list
// with made-up versions. Each case starts on the list:
//   - a full swipe, a flick and a swipe from the left edge go back to the
//     lyrics, and the sidebar never comes out;
//   - a short swipe, a swipe left and an up-and-down drag stay on the list;
//   - the list slides out without a step back, and opens again after;
//   - on an old version, a swipe right still goes back to the list.
// The touches are made up in the page, at one move a frame. With
// --engine chromium they go through the browser's own touch input instead,
// so an up-and-down drag really scrolls the list.
//
//   node tools/back-swipe-check.mjs --root . --extension path/to/script.js [--engine webkit|chromium]
//
// --root serves the site's own files from that folder (serve-from-root.mjs).
// --extension is the site's extension script, the one that draws the
// versions list; the check serves it as the extension a visitor gets.
// Needs playwright-core and a browser Playwright has
// installed. Point PLAYWRIGHT_CORE at the package folder if it isn't
// installed here.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { serveFromRoot } from './serve-from-root.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const siteUrl = option('--url', 'https://lyriclike.com/');
const engine = option('--engine', 'webkit');
const root = option('--root', null);
const extensionPath = option('--extension', null);
const EXTENSION_URL = '/back-swipe-check-extension.js';
if (!extensionPath) {
  console.error('Name the extension script that draws the versions list: --extension path/to/script.js');
  process.exit(2);
}
// Moves against the slide smaller than this are rounding, not a jump.
const TOLERANCE_PX = 1;
const PAGE_ID = 'check-page';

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

// Enough versions that the list scrolls.
const now = Date.now();
const VERSIONS = Array.from({ length: 30 }, (_, i) => ({
  id: `v${i}`, name: '', saved_at: new Date(now - i * 5 * 3600e3).toISOString(),
  snippet: `line ${i} of the song`, writers: [], can_delete: true,
}));

function json(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

// Signed out, the site still loads its extension; the versions list asks
// only for the versions and, for an old one, its words.
async function fakeServer(context) {
  const origin = new URL(siteUrl).origin;
  if (root) await serveFromRoot(context, siteUrl, root);
  const script = await readFile(extensionPath);
  await context.route(`${origin}${EXTENSION_URL}`, route => route.fulfill({ body: script, contentType: 'text/javascript' }));
  await context.route(`${origin}/api/me`, route => json(route, { extension_script_url: EXTENSION_URL }, 401));
  await context.route(`${origin}/api/history/**`, route => {
    const parts = new URL(route.request().url()).pathname.split('/').filter(Boolean);
    if (parts.length > 3) return json(route, { title: 'Old', body: 'an old line\nanother old line' });
    return json(route, { versions: VERSIONS, can_edit: true });
  });
}

// Runs in the page: helpers the cases share, on window.check.
function addHelpers(pageId) {
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const sidePanel = () => document.getElementById('side-panel');
  const sidebar = () => document.getElementById('sidebar');
  const xOf = el => {
    const transform = getComputedStyle(el).transform;
    return transform === 'none' ? 0 : Math.round(new DOMMatrixReadOnly(transform).m41 * 10) / 10;
  };
  const isSidebarOut = () => window.Sidebar.isOpen() || sidebar().getBoundingClientRect().right > 1;
  const fire = (target, type, x, y) => {
    const touch = { clientX: x, clientY: y, identifier: 1, target };
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [touch] });
    Object.defineProperty(event, 'changedTouches', { value: [touch] });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  // Drags from (x, y) by (dx, dy) a frame (and stepMs more), `steps` times,
  // then lets go, noting each frame where the side panel is once let go,
  // and whether the sidebar ever showed.
  async function swipe({ x, y = 420, dx, dy = 0, steps, stepMs = 0, target }) {
    const at = target || document.elementFromPoint(x, y);
    const xs = [0];
    let isSidebarSeen = false;
    let isPrevented = fire(at, 'touchstart', x, y);
    for (let i = 1; i <= steps; i++) {
      await frame();
      if (stepMs) await wait(stepMs);
      isPrevented = fire(at, 'touchmove', x + dx * i, y + dy * i) || isPrevented;
      xs[0] = xOf(sidePanel());
      isSidebarSeen = isSidebarSeen || isSidebarOut();
    }
    fire(at, 'touchend', x + dx * steps, y + dy * steps);
    for (let i = 0; i < 40; i++) {
      await frame();
      if (!sidePanel().hidden) xs.push(xOf(sidePanel()));
      isSidebarSeen = isSidebarSeen || isSidebarOut();
    }
    await wait(200);
    return { xs, isSidebarSeen, isPrevented };
  }
  async function openList() {
    if (window.SidePanel.isOpen()) return true;
    const button = document.querySelector('button[aria-label="Version history"]');
    button.click();
    for (let i = 0; i < 60 && !document.querySelector('.side-panel .history-row'); i++) await wait(50);
    await wait(400);
    return Boolean(document.querySelector('.side-panel .history-row'));
  }
  // Where the writer is: on the lyrics, the list or an old version, and
  // whether anything of the swipe is left behind.
  function where() {
    const main = document.querySelector('.main');
    const left = [...main.classList].filter(name => /swiping|settling/.test(name));
    const bar = document.getElementById('bottom-nav');
    let screen = 'lyrics';
    if (window.PagePreview.isOpen()) screen = 'version';
    else if (window.SidePanel.isOpen()) screen = 'list';
    const lyricsShown = getComputedStyle(document.querySelector('.lyrics-panel')).display !== 'none';
    const barButtons = getComputedStyle(document.getElementById('bar-switches')).display !== 'none';
    return {
      screen, left, lyricsShown, barButtons, hasSlot: bar.classList.contains('has-bar-slot'),
      sidebar: window.Sidebar.isOpen(), panelX: window.SidePanel.isOpen() ? xOf(sidePanel()) : null,
    };
  }
  window.check = { swipe, openList, where, wait, pageId };
}

const { [engine]: browserType } = await loadPlaywright();
const browser = await browserType.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await fakeServer(context);
const page = await context.newPage();
const errors = [];
// WebKit reports a ResizeObserver that settles over two frames; it is harmless.
page.on('pageerror', error => {
  if (!/ResizeObserver loop/.test(error.message)) errors.push(error.message);
});
await page.goto(siteUrl, { waitUntil: 'load' });
await page.waitForFunction(() => window.PreviewSwipe && window.SidePanel && window.Sidebar);
await page.waitForFunction(() => document.querySelector('button[aria-label="Version history"]'), null, { timeout: 15000 });
await page.waitForTimeout(1500);
await page.evaluate(addHelpers, PAGE_ID);
const cdp = engine === 'chromium' ? await context.newCDPSession(page) : null;

// Through the browser's own touch input, so the page scrolls as a finger
// would scroll it.
async function realSwipe({ x, y = 420, dx, dy = 0, steps, stepMs = 0 }) {
  const point = i => [{ x: x + dx * i, y: y + dy * i }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(i) });
    await page.waitForTimeout(16 + stepMs);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
}

// Frames where xs moves against direction (+1 out, -1 back in).
function backwardSteps(xs, direction) {
  const steps = [];
  for (let i = 1; i < xs.length; i++) {
    if ((xs[i] - xs[i - 1]) * direction < -TOLERANCE_PX) steps.push(`${xs[i - 1]} -> ${xs[i]}`);
  }
  return steps;
}

async function fromList(label, gesture, expect) {
  const isOpen = await page.evaluate(() => window.check.openList());
  if (!isOpen) {
    check(false, `${label}: the versions list opened`);
    return null;
  }
  const run = cdp
    ? await realSwipe(gesture).then(() => ({ xs: [], isSidebarSeen: null, isPrevented: null }))
    : await page.evaluate(g => window.check.swipe(g), gesture);
  const at = await page.evaluate(() => window.check.where());
  const sidebarNote = run.isSidebarSeen === null ? at.sidebar : run.isSidebarSeen;
  const isClean = at.left.length === 0;
  const isRight = expect === 'lyrics'
    ? at.screen === 'lyrics' && at.lyricsShown && !at.hasSlot && at.barButtons
    : at.screen === 'list' && at.panelX === 0;
  // Let go, the list slides on out, or back in, without a step the other way.
  const back = backwardSteps(run.xs, expect === 'lyrics' ? 1 : -1);
  check(isRight && !sidebarNote && isClean && back.length === 0,
    `${label}: ends on the ${expect}${sidebarNote ? ', but the sidebar came out' : ''}`
    + `${isClean ? '' : ` (left on: ${at.left.join(' ')})`}${back.length ? ` (stepped back: ${back.join(', ')})` : ''}`
    + `${isRight ? '' : ` (ended on the ${at.screen}, ${JSON.stringify(at)})`}`);
  return { run, at };
}

console.log(`${engine} at ${siteUrl}${root ? ` from ${root}` : ''}, extension from ${extensionPath}`);
await fromList('full swipe', { x: 60, dx: 20, steps: 15 }, 'lyrics');
// Short of half the width, so only its speed closes it.
await fromList('flick', { x: 120, dx: 40, steps: 3 }, 'lyrics');
await fromList('swipe from the left edge', { x: 4, dx: 20, steps: 15 }, 'lyrics');
// Slow enough not to count as a flick.
await fromList('short swipe', { x: 60, dx: 10, steps: 8, stepMs: 40 }, 'list');
await fromList('swipe left', { x: 300, dx: -20, steps: 10 }, 'list');

// An up-and-down drag on a list long enough to scroll.
const scroll = await fromList('up-and-down drag', { x: 200, y: 600, dx: 1, dy: -25, steps: 12 }, 'list');
if (cdp && scroll) {
  const scrolled = await page.evaluate(() => document.querySelector('.side-panel .history-list').scrollTop);
  check(scrolled > 0, `up-and-down drag scrolls the list (scrollTop ${scrolled})`);
} else if (scroll) {
  check(scroll.run.isPrevented === false, 'up-and-down drag is left to scroll the list (not prevented)');
}

// The list opens again after a swipe closed it, with its rows.
await fromList('full swipe, again', { x: 60, dx: 20, steps: 15 }, 'lyrics');
check(await page.evaluate(() => window.check.openList()), 'the list opens again after a swipe closed it');

// On an old version, a swipe right goes back to the list, not the lyrics.
await page.evaluate(() => document.querySelectorAll('.side-panel .history-row[data-version-id] .history-pick')[1].click());
await page.waitForTimeout(1200);
const onVersion = await page.evaluate(() => window.check.where());
check(onVersion.screen === 'version', `a version opens from the list (on the ${onVersion.screen})`);
if (cdp) await realSwipe({ x: 60, dx: 20, steps: 15 });
else await page.evaluate(() => window.check.swipe({ x: 60, dx: 20, steps: 15 }));
const afterVersion = await page.evaluate(() => window.check.where());
check(afterVersion.screen === 'list' && !afterVersion.sidebar && afterVersion.left.length === 0,
  `swipe on an old version goes back to the list (on the ${afterVersion.screen})`);

check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
await browser.close();
process.exit(failures.length ? 1 : 0);
