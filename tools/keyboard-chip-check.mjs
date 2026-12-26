// Checks that the phone's rhymes chip glides when the keyboard comes or goes,
// in a real browser, WebKit by default as it is what the iPhone runs. There
// is no keyboard here, so the visible area is made to shrink and grow in one
// step while the title is being edited, as iOS reports it: the window itself
// keeps its size there. It fails when the chip covers too
// much of the trip in one frame, never settles on its spot, or is left with
// an inline style.
//
//   node tools/keyboard-chip-check.mjs --url https://lyriclike.com/ --root .
//
// --root serves the site's own files from that folder in place of the
// network. Needs playwright-core; point PLAYWRIGHT_CORE at the package folder
// if it isn't installed here.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serveFromRoot } from './serve-from-root.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const siteUrl = option('--url', 'http://localhost:8788/');
const engine = option('--engine', 'webkit');
const root = option('--root', null);
const TALL = { width: 393, height: 852 };
const SHORT_PX = 500;
const MAX_STEP_SHARE = 0.35;
const WATCH_MS = 1300;

const from = process.env.PLAYWRIGHT_CORE;
const playwright = await import(from ? pathToFileURL(`${from}/index.mjs`).href : 'playwright-core');
const browser = await playwright[engine].launch();
let failed = false;

function check(ok, label) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failed = true;
}

// Runs in the page: where the chip's middle is, every frame.
function watchChip(ms) {
  const chip = document.getElementById('rhymes-chip');
  const spots = [];
  const end = performance.now() + ms;
  window.chipWatch = new Promise(done => {
    (function look() {
      const box = chip.getBoundingClientRect();
      spots.push(box.top + box.height / 2);
      if (performance.now() < end) requestAnimationFrame(look);
      else done({ spots, style: chip.getAttribute('style') || '' });
    })();
  });
}

async function resizeAndCheck(page, height, label, changeFocus) {
  await page.evaluate(watchChip, WATCH_MS);
  await page.evaluate(changeFocus);
  // The keyboard's own slide: the iPhone reports it only at the end.
  await page.waitForTimeout(300);
  await page.evaluate(px => {
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => px });
    window.visualViewport.dispatchEvent(new Event('resize'));
  }, height);
  const { spots, style } = await page.evaluate(() => window.chipWatch);
  const trip = Math.abs(spots.at(-1) - spots[0]);
  const steps = spots.slice(1).map((spot, i) => Math.abs(spot - spots[i]));
  const biggest = Math.max(...steps);
  check(trip > 200, `${label}: the chip moves (${Math.round(trip)}px)`);
  check(biggest <= trip * MAX_STEP_SHARE,
    `${label}: no jump (biggest step ${Math.round(biggest)}px over ${steps.filter(s => s > 0.5).length} moving frames)`);
  check(steps.slice(-5).every(step => step < 0.5), `${label}: it settles`);
  check(!style, `${label}: no inline style left (${style})`);
  return spots;
}

try {
  const context = await browser.newContext({ viewport: TALL, hasTouch: true });
  // Not a first visit: the quiet start hides the chip.
  await context.addInitScript(() => localStorage.setItem('sample_seen', '1'));
  const page = await context.newPage();
  if (root) await serveFromRoot(page, siteUrl, resolve(root));
  await page.goto(siteUrl);
  await page.waitForSelector('#rhymes-chip', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1500);
  const up = await resizeAndCheck(page, SHORT_PX, 'keyboard up',
    () => document.getElementById('lyrics-panel-title').focus());
  const down = await resizeAndCheck(page, TALL.height, 'keyboard down',
    () => document.activeElement.blur());
  check(Math.abs(down.at(-1) - up[0]) < 1, 'it ends where it began');
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
