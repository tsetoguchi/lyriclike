// Checks the quiet first visit's bubbles in a real browser, at a phone's
// width (390px) and a computer's (1280px): the buttons pop in one at a time,
// nearest first, the gap token apart, all landed by the 1000ms cap; only on
// a first visit and only once; a key early or late in the pop puts them all
// in place at once; Reduce Motion gives
// one fade with no growing. --trace also records a Chrome Performance trace
// of the pop and fails on a dropped frame, or a layout or paint after the
// reveal's own first frame.
//
//   node tools/quiet-pop-check.mjs [--url http://localhost:8788/] [--trace]
//
// Needs playwright-core and a Chromium Playwright has installed. Point
// PLAYWRIGHT_CORE at the package folder if it isn't installed here.
import { pathToFileURL } from 'node:url';

const WIDTHS = [{ width: 390, height: 844 }, { width: 1280, height: 800 }];
const POP_MS = 250;
const ALL_DONE_MS = 1000;
// A key just after the first bubble starts, and one just before the last.
const SETTLE_EARLY_MS = 100;
const SETTLE_BEFORE_LAST_MS = 40;
const PAUSE_MS = 1500;
const WORDS = 'I left the porch light on';
// A frame at 60Hz, with room for timer noise.
const FRAME_MS = 1000 / 60;
const DROPPED_FRAME_MS = FRAME_MS * 1.5;

const args = process.argv.slice(2);
const urlAt = args.indexOf('--url');
const siteUrl = urlAt >= 0 ? args[urlAt + 1] : 'http://localhost:8788/';
const withTrace = args.includes('--trace');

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

// Each pop the page played: which button, when it starts, and what it moves.
function readPops(page) {
  return page.evaluate(() => document.getAnimations().map(animation => {
    const { target } = animation.effect;
    const frames = animation.effect.getKeyframes();
    return {
      id: target.id || `${target.parentElement.id} > ${target.className}`,
      delay: animation.effect.getTiming().delay,
      duration: animation.effect.getTiming().duration,
      scales: frames.some(frame => frame.transform),
      fades: frames.some(frame => frame.opacity !== undefined),
      playState: animation.playState,
    };
  }).filter(pop => pop.fades));
}

async function freshVisit(browser, size, { reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: size, colorScheme: 'dark', reducedMotion });
  const page = await context.newPage();
  await page.goto(siteUrl);
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();
  return { context, page };
}

// Types, then waits for the pause to bring the buttons back.
async function writeAndPause(page) {
  await page.click('#lyrics');
  await page.keyboard.type(WORDS);
  await page.waitForFunction(() => !document.body.classList.contains('quiet-bar'), null,
    { timeout: PAUSE_MS * 3 });
}

async function checkOrder(browser, size) {
  const { context, page } = await freshVisit(browser, size);
  await writeAndPause(page);
  const pops = (await readPops(page)).filter(pop => pop.scales);
  const where = await page.evaluate((ids) => {
    const chip = document.getElementById('rhymes-chip');
    const start = chip && chip.getClientRects().length ? chip : document.getElementById('lyrics');
    const centre = el => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
    const [ox, oy] = centre(start);
    return ids.map(id => {
      const el = document.getElementById(id) || document.querySelector(id);
      const [x, y] = centre(el);
      return Math.hypot(x - ox, y - oy);
    });
  }, pops.map(pop => pop.id));
  pops.forEach((pop, i) => { pop.distance = Math.round(where[i]); });
  pops.sort((a, b) => a.delay - b.delay || a.distance - b.distance);
  console.log(`  ${size.width}px:`, pops.map(pop => `${pop.id}@${pop.delay}ms (${pop.distance}px)`).join(', '));
  check(pops.length > 0, `${size.width}px: buttons pop in`);
  check(pops.every((pop, i) => i === 0 || pop.distance >= pops[i - 1].distance),
    `${size.width}px: nearest first, outward`);
  const gapMs = await page.evaluate(() => readMotionMs('--stagger-bubble'));
  const delays = pops.map(pop => pop.delay);
  check(new Set(delays).size === delays.length, `${size.width}px: one button per step`);
  check(delays.every((delay, i) => Math.abs(delay - i * gapMs) < 1),
    `${size.width}px: each step ${gapMs}ms (the token), starting at 0`);
  check(pops.every(pop => pop.duration === POP_MS), `${size.width}px: each pop is ${POP_MS}ms`);
  check(Math.max(...delays) + POP_MS <= ALL_DONE_MS, `${size.width}px: all landed by ${ALL_DONE_MS}ms`);
  await context.close();
}

async function checkOnlyOnce(browser, size) {
  const { context, page } = await freshVisit(browser, size);
  await writeAndPause(page);
  await page.waitForTimeout(ALL_DONE_MS + 100);
  // Later reveals: the sidebar opening, a second pause, a reload.
  await page.keyboard.type('\nThe way you said');
  await page.waitForTimeout(PAUSE_MS + 200);
  await page.evaluate(() => document.getElementById('rail-open-btn')?.click());
  await page.waitForTimeout(300);
  check((await readPops(page)).filter(pop => pop.scales).length === 0,
    `${size.width}px: no pop on a later reveal`);
  await page.reload();
  await page.click('#lyrics');
  await page.keyboard.type(' again');
  await page.waitForTimeout(PAUSE_MS + 200);
  check((await readPops(page)).filter(pop => pop.scales).length === 0,
    `${size.width}px: no pop on a later visit`);
  await context.close();
}

async function checkSettle(browser, size, when) {
  const { context, page } = await freshVisit(browser, size);
  // Holds on to the pops as they start: finished ones leave getAnimations().
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (document.body.classList.contains('quiet-bar')) return;
      observer.disconnect();
      window.quietPops = document.getAnimations();
      window.quietPopAt = performance.now();
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  });
  await writeAndPause(page);
  const lastStart = await page.evaluate(() => Math.max(...window.quietPops
    .map(animation => animation.effect.getTiming().delay)));
  const atMs = when === 'early' ? SETTLE_EARLY_MS : lastStart - SETTLE_BEFORE_LAST_MS;
  await page.waitForFunction(ms => performance.now() - window.quietPopAt >= ms, atMs);
  await page.keyboard.type('!');
  const { states, after } = await page.evaluate(() => ({
    states: window.quietPops.map(animation => animation.playState),
    after: performance.now() - window.quietPopAt,
  }));
  console.log(`  ${size.width}px: typed ${Math.round(after)}ms into the pop (last starts at ${lastStart}ms)`);
  check(after < lastStart, `${size.width}px: the key at ~${atMs}ms landed before the last bubble started`);
  check(states.length > 0 && states.every(state => state === 'finished'),
    `${size.width}px: a key at ~${atMs}ms puts every button in place at once`);
  await context.close();
}

async function checkReducedMotion(browser, size) {
  const { context, page } = await freshVisit(browser, size, { reducedMotion: 'reduce' });
  await writeAndPause(page);
  const pops = await readPops(page);
  check(pops.length > 0 && pops.every(pop => !pop.scales), `${size.width}px: Reduce Motion never scales`);
  check(pops.every(pop => pop.delay === 0), `${size.width}px: Reduce Motion fades all together`);
  await context.close();
}

// A trace from the reveal to the last landing. The reveal's first frame
// lays out once (the buttons coming back); after it nothing may lay out or
// paint, and no frame may run long.
async function checkTrace(browser, size) {
  const { context, page } = await freshVisit(browser, size);
  await page.click('#lyrics');
  await page.keyboard.type(WORDS);
  const cdp = await context.newCDPSession(page);
  const events = [];
  cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value));
  const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.start', {
    categories: 'devtools.timeline,disabled-by-default-devtools.timeline.frame,blink.user_timing',
    transferMode: 'ReportEvents',
  });
  const frameGaps = await page.evaluate(({ pauseMs, allDoneMs }) => new Promise(resolve => {
    const observer = new MutationObserver(() => {
      if (document.body.classList.contains('quiet-bar')) return;
      observer.disconnect();
      performance.mark('reveal');
      const times = [];
      const start = performance.now();
      const tick = now => {
        times.push(now);
        if (now - start < allDoneMs) requestAnimationFrame(tick);
        else { performance.mark('landed'); resolve(times.slice(1).map((t, i) => t - times[i])); }
      };
      requestAnimationFrame(tick);
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    setTimeout(() => resolve(null), pauseMs * 3);
  }), { pauseMs: PAUSE_MS, allDoneMs: ALL_DONE_MS });
  await cdp.send('Tracing.end');
  await done;
  const mark = name => events.find(e => e.name === name && e.cat.includes('user_timing'))?.ts;
  const reveal = mark('reveal');
  const landed = mark('landed');
  // The first frame after the reveal is the buttons coming back.
  const firstFrame = events
    .filter(e => e.name === 'Paint' && e.ts > reveal)
    .reduce((end, e) => Math.min(end, e.ts + (e.dur || 0)), Infinity);
  const after = events.filter(e => e.ts > firstFrame && e.ts < landed);
  const layouts = after.filter(e => e.name === 'Layout').length;
  const paints = after.filter(e => e.name === 'Paint').length;
  const dropped = events.filter(e => e.name === 'DroppedFrame' && e.ts > reveal && e.ts < landed).length;
  const longGaps = (frameGaps || []).filter(gap => gap > DROPPED_FRAME_MS).length;
  console.log(`  ${size.width}px trace: ${layouts} layouts, ${paints} paints, ${dropped} dropped, `
    + `${longGaps} long frames of ${(frameGaps || []).length}`);
  check(frameGaps !== null, `${size.width}px: trace caught the reveal`);
  check(layouts === 0 && paints === 0, `${size.width}px: no layout or paint from the pop`);
  check(dropped === 0 && longGaps === 0, `${size.width}px: no dropped frames`);
  await context.close();
}

const { chromium } = await loadPlaywright();
const browser = await chromium.launch();
try {
  for (const size of WIDTHS) {
    await checkOrder(browser, size);
    await checkOnlyOnce(browser, size);
    await checkSettle(browser, size, 'early');
    await checkSettle(browser, size, 'late');
    await checkReducedMotion(browser, size);
    if (withTrace) await checkTrace(browser, size);
  }
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} failed` : '\nall passed');
process.exit(failures.length ? 1 : 0);
