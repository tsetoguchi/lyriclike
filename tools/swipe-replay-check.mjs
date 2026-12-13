// Replays real iPhone swipes (test/fixtures/swipe-feel, recorded with
// tools/touch-log) through the page in a real browser, WebKit by default,
// at the times they were made, and checks each ends on the screen it was
// meant to: the rhymes, the lyrics or the sidebar. A swipe meant to switch
// that doesn't, or a nudge or scroll that switches, fails.
//
//   node tools/swipe-replay-check.mjs [--url http://localhost:8788/] [--engine webkit|chromium]
//   node tools/swipe-replay-check.mjs --url https://lyriclike.com/ --root .
//
// A fixture with `skip` set is a take that didn't do what its step asked
// (the reason is in `skip`); it is listed, not judged.
//
// Needs playwright-core and a browser Playwright has installed. Point
// PLAYWRIGHT_CORE at the package folder if it isn't installed here.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serveFromRoot } from './serve-from-root.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const siteUrl = option('--url', 'http://localhost:8788/');
const engine = option('--engine', 'webkit');
const root = option('--root', null);
const FIXTURES = fileURLToPath(new URL('../test/fixtures/swipe-feel/', import.meta.url));
// The page waits this long after a swipe for the spring to rest, as the
// recorder did before reading where it ended.
const SETTLE_WAIT_MS = 900;

async function loadPlaywright() {
  const from = process.env.PLAYWRIGHT_CORE;
  if (from) return import(pathToFileURL(`${from}/index.mjs`).href);
  return import('playwright-core');
}

const swipes = readdirSync(FIXTURES).filter(name => name.endsWith('.json')).sort()
  .map(name => ({ file: name, ...JSON.parse(readFileSync(`${FIXTURES}${name}`, 'utf8')) }));
const { viewport } = swipes[0];

// Runs in the page: puts it on the swipe's first screen, plays the touches
// at their recorded times on whatever is under the finger, and returns the
// screen it rests on.
function replay({ swipe, settleMs }) {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const screenNow = () => {
    if (document.body.classList.contains('sidebar-open')) return 'sidebar';
    return document.querySelector('.main').classList.contains('show-rhymes') ? 'rhymes' : 'lyrics';
  };
  return (async () => {
    window.Sidebar.hide();
    window.switchMobileTab(swipe.start === 'rhymes' ? 'rhymes' : 'lyrics');
    if (swipe.start === 'sidebar') window.Sidebar.show();
    await wait(settleMs);
    const target = document.elementFromPoint(swipe.startX, swipe.startY);
    let point = { x: swipe.startX, y: swipe.startY };
    const fire = type => {
      const touch = { clientX: point.x, clientY: point.y, identifier: 1, target };
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [touch] });
      Object.defineProperty(event, 'changedTouches', { value: [touch] });
      target.dispatchEvent(event);
    };
    const t0 = performance.now();
    fire('touchstart');
    for (const move of [...swipe.moves, { ...swipe.end, isEnd: true }]) {
      const due = move.t - (performance.now() - t0);
      if (due > 0) await wait(due);
      point = { x: move.x, y: move.y };
      fire(move.isEnd ? 'touchend' : 'touchmove');
    }
    await wait(settleMs);
    return screenNow();
  })();
}

const playwright = await loadPlaywright();
const browser = await playwright[engine].launch();
const context = await browser.newContext({
  viewport, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: playwright.devices['iPhone 15'].userAgent,
});
await context.route(/google-analytics|googletagmanager|cloudflareinsights/, route => route.abort());
if (root) await serveFromRoot(context, siteUrl, root);
const page = await context.newPage();
console.log(`${engine} at ${siteUrl}${root ? ` from ${resolve(root)}` : ''}, ${viewport.width}x${viewport.height}`);
await page.goto(siteUrl, { waitUntil: 'networkidle' });
await page.evaluate(() => {
  const textarea = document.getElementById('lyrics');
  textarea.value = Array.from({ length: 40 }, () => 'The city burns so bright tonight').join('\n');
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.blur();
});
await page.waitForTimeout(2000);

const failures = [];
for (const swipe of swipes) {
  const result = await page.evaluate(replay, { swipe, settleMs: SETTLE_WAIT_MS });
  const label = `${swipe.file}: ${swipe.start} -> ${result} (meant ${swipe.meant})`;
  if (swipe.skip) {
    console.log(`skip ${label}: ${swipe.skip}`);
    continue;
  }
  const isRight = result === swipe.meant;
  console.log(`${isRight ? 'ok  ' : 'FAIL'} ${label}`);
  if (!isRight) failures.push(label);
}

await browser.close();
console.log(failures.length ? `\n${failures.length} failed` : '\nall passed');
process.exit(failures.length ? 1 : 0);
