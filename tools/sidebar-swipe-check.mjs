// Checks the phone sidebar's swipes in a real browser, WebKit by default as
// it is what the iPhone runs. It samples where the sidebar shows on every
// frame and fails on any frame that moves against the swipe:
//   - a swipe open and a swipe shut, through the spring to well after rest
//     (Safari once snapped it back to the release spot as the spring ended)
//   - grabbed mid-spring it holds still, and let go it settles from there
//   - shut by sidebar.js mid-spring (a scrim tap) it heads shut from where
//     it was (Safari once slid it from the spring's end first)
// The touches are made up in the page, at one move a frame.
//
//   node tools/sidebar-swipe-check.mjs [--url http://localhost:8788/] [--engine webkit|chromium]
//   node tools/sidebar-swipe-check.mjs --url https://lyriclike.com/ --root .
//
// --root serves the site's own files from that folder (serve-from-root.mjs).
//
// Needs playwright-core and a browser Playwright has installed. Point
// PLAYWRIGHT_CORE at the package folder if it isn't installed here.
import { pathToFileURL } from 'node:url';
import { serveFromRoot } from './serve-from-root.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const siteUrl = option('--url', 'http://localhost:8788/');
const engine = option('--engine', 'webkit');
const root = option('--root', null);
// Moves against the swipe smaller than this are rounding, not a jump.
const TOLERANCE_PX = 1;
// A grab may land up to about a frame of travel from where it was seen.
const GRAB_PX = 30;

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

// Frames where xs moves against direction (+1 opening, -1 shutting).
function backwardSteps(xs, direction) {
  const steps = [];
  for (let i = 1; i < xs.length; i++) {
    if ((xs[i] - xs[i - 1]) * direction < -TOLERANCE_PX) steps.push(`${xs[i - 1]} -> ${xs[i]}`);
  }
  return steps;
}

// Runs in the page: plays every case and returns each frame's x.
function playSwipes() {
  const sidebar = document.getElementById('sidebar');
  const scrim = document.getElementById('sidebar-scrim');
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const xNow = () => {
    const transform = getComputedStyle(sidebar).transform;
    const x = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
    return Math.round(x * 10) / 10;
  };
  const fire = (target, type, x) => {
    const touch = { clientX: x, clientY: 400, identifier: 1, target };
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [touch] });
    Object.defineProperty(event, 'changedTouches', { value: [touch] });
    target.dispatchEvent(event);
  };
  const framesOf = async (count, xs) => {
    for (let i = 0; i < count; i++) {
      await frame();
      xs.push(xNow());
    }
    return xs;
  };
  async function swipe(target, fromX, step, xs = []) {
    fire(target, 'touchstart', fromX);
    let x = fromX;
    for (let i = 0; i < 6; i++) {
      await frame();
      x += step;
      fire(target, 'touchmove', x);
      xs.push(xNow());
    }
    fire(target, 'touchend', x);
    return xs;
  }
  const edge = () => document.elementFromPoint(5, 400) || document.body;

  return (async () => {
    const open = await framesOf(70, await swipe(edge(), 5, 25));
    const isOpen = window.Sidebar.isOpen();
    await wait(300);
    const shut = await framesOf(70, await swipe(scrim, 300, -25));
    const isShut = !window.Sidebar.isOpen();
    await wait(300);

    await swipe(edge(), 5, 25);
    await framesOf(5, []);
    const grabbedAt = xNow();
    fire(sidebar, 'touchstart', 100);
    const held = await framesOf(5, []);
    fire(sidebar, 'touchend', 100);
    const settle = await framesOf(50, [held.at(-1)]);
    window.Sidebar.hide();
    await wait(800);

    await swipe(edge(), 5, 25);
    await framesOf(5, []);
    const closing = [xNow()];
    window.Sidebar.hide();
    await framesOf(40, closing);
    return { open, isOpen, shut, isShut, grabbedAt, held, settle, closing };
  })();
}

const { [engine]: browserType } = await loadPlaywright();
const browser = await browserType.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
if (root) await serveFromRoot(page, siteUrl, root);
await page.goto(siteUrl, { waitUntil: 'load' });
await page.waitForFunction(() => window.Sidebar && window.SidebarSwipe);
await page.waitForTimeout(2500);
const run = await page.evaluate(playSwipes);
await browser.close();

console.log(`${engine} at ${siteUrl}${root ? ` from ${root}` : ''}`);
const openBack = backwardSteps(run.open, 1);
check(openBack.length === 0 && run.isOpen && run.open.at(-1) === 0,
  `swipe open springs to open with no step back${openBack.length ? ` (${openBack.join(', ')})` : ''}`);
const shutBack = backwardSteps(run.shut, -1);
check(shutBack.length === 0 && run.isShut,
  `swipe shut springs to shut with no step back${shutBack.length ? ` (${shutBack.join(', ')})` : ''}`);
const drift = Math.max(...run.held.map(x => Math.abs(x - run.held[0])));
check(drift <= TOLERANCE_PX && Math.abs(run.held[0] - run.grabbedAt) <= GRAB_PX,
  `grabbed mid-spring it holds still (seen ${run.grabbedAt}, held ${run.held.join(' ')})`);
const settleBack = backwardSteps(run.settle, 1);
check(settleBack.length === 0 && run.settle.at(-1) === 0,
  `let go again it settles open from there${settleBack.length ? ` (${settleBack.join(', ')})` : ''}`);
// Shut mid-way out, it carries on out a moment at the speed it had, as iOS
// turns a moving view around, then heads shut and never steps back again.
const turnAt = run.closing.indexOf(Math.max(...run.closing));
const outward = run.closing.slice(0, turnAt + 1);
const outSteps = outward.slice(1).map((x, i) => x - outward[i]);
const isEasingOut = outSteps.every((step, i) => i === 0 || step <= outSteps[i - 1] + TOLERANCE_PX);
const closingBack = backwardSteps(run.closing.slice(turnAt), -1);
check(isEasingOut && closingBack.length === 0 && run.closing.at(-1) < run.closing[0],
  `shut by sidebar.js mid-spring it eases through the turn and heads shut (${run.closing.slice(0, 6).join(' ')}${closingBack.length ? `; back: ${closingBack.join(', ')}` : ''})`);

process.exit(failures.length ? 1 : 0);
