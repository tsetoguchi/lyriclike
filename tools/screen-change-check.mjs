// Checks the phone's screen changes in a real browser, WebKit by default as
// it is what the iPhone runs, signed in with a made-up account (every /api
// answer is made up here, so nothing real is read or saved). It watches
// every frame after each tap and fails a change that breaks one of these:
//   1. One tap, one motion: no part moves twice, and while a screen slides
//      nothing else on it moves.
//   2. Nothing behind shows: the sidebar stays out of sight unless the tap
//      was for the sidebar.
//   3. Nothing slides into place after the screen is up: what rests on the
//      bar (the rhymes chip) is where it belongs from its first frame.
//   4. Nothing moving steps back.
// Each was seen on an iPhone: closing a sidebar already shut flashed it
// open and sprang it shut (making a page, opening an extension's panel),
// and the rhymes chip rode up 54px after an extension's panel shut, and the
// Invite sheet jumped up whole and shook, as focusing its Copy button while
// the sheet was still under the screen scrolled the dim behind it.
// Frames in a headless browser come unevenly, so holds aren't judged here:
// a phone recording is the check for those.
//
//   node tools/screen-change-check.mjs [--url https://lyriclike.com/] [--root .] [--engine webkit|chromium]
//
// --root serves the site's own files from that folder (serve-from-root.mjs),
// so a branch can be checked against the live site's failures.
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
// Moves smaller than this are rounding, not motion.
const TOLERANCE_PX = 1;
const SETTLE_MS = 1300;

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

// The made-up account and its one page.
const NOW = Date.now();
const PAGE = {
  id: 'p1', title: 'App Features', body: 'Key\nX = Complete\n\n1. Sorting rhymes\n2. Synonyms\n',
  revision: 1, updated_at: NOW, created_at: NOW, share_count: 0, owner_name: 'Tester', role: 'owner', live: false,
};
const ACCOUNT = {
  id: 'u1', email: 'tester@example.com', name: 'Tester', avatar_url: null, has_password: true, providers: [],
  can_share: false, page_count: 1, page_limit: 5, people_limit: 3, limits_enforced: false,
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
  if (path.startsWith('/api/lyrics/') && method === 'PUT') {
    return json({ id: path.split('/').pop(), title: 'Untitled', updated_at: NOW, revision: 0 });
  }
  return json({});
}

// Runs in the page: from start() to stop(), each frame's sidebar edge, the
// rhymes chip's own lift above its panel (the panel's settle carries it, and
// that is the panel's motion), the view transitions begun, and every
// animation that moves something, by the part it moves and the frames it ran.
function installRecorder() {
  const rec = { frames: [], slides: 0, running: false };
  window.screenRec = rec;
  const start = document.startViewTransition && document.startViewTransition.bind(document);
  if (start) {
    document.startViewTransition = (update) => {
      rec.slides += 1;
      return start(update);
    };
  }
  const MOVES = /transform|translate|left|top|right|bottom|inset|height|width|margin/;
  const ids = new WeakMap();
  let nextId = 1;
  const isMove = (animation) => {
    if (animation.transitionProperty) return MOVES.test(animation.transitionProperty);
    const keyframes = animation.effect && animation.effect.getKeyframes ? animation.effect.getKeyframes() : [];
    return keyframes.some(frame => Object.keys(frame).some(key => MOVES.test(key)));
  };
  const partOf = (animation) => {
    const { target, pseudoElement } = animation.effect || {};
    if (!target) return '?';
    const name = target.id ? `#${target.id}` : `${target.tagName.toLowerCase()}.${String(target.className).split(' ')[0]}`;
    return name + (pseudoElement || '');
  };
  rec.start = () => {
    rec.frames = [];
    rec.slides = 0;
    rec.moves = new Map();
    rec.running = true;
    const sidebar = document.getElementById('sidebar');
    const chip = document.getElementById('rhymes-chip');
    const sheet = document.getElementById('invite-panel');
    const tick = () => {
      if (!rec.running) return;
      const index = rec.frames.length;
      const chipShown = chip && chip.checkVisibility();
      const chipLift = chipShown ? getComputedStyle(chip).translate.split(' ')[1] || '0px' : null;
      rec.frames.push({
        sidebarEdge: getComputedStyle(sidebar).visibility === 'visible' ? Math.round(sidebar.getBoundingClientRect().right) : 0,
        chipLift: chipLift === null ? null : Math.round(parseFloat(chipLift)),
        sheetTop: sheet.parentElement.hidden ? null : Math.round(sheet.getBoundingClientRect().top),
        sliding: document.getAnimations().some(a => (a.effect && a.effect.pseudoElement || '').includes('view-transition')),
      });
      for (const animation of document.getAnimations()) {
        if (!ids.has(animation)) ids.set(animation, nextId++);
        const id = ids.get(animation);
        if (!rec.moves.has(id)) {
          if (isMove(animation)) rec.moves.set(id, { part: partOf(animation), first: index, last: index });
        } else rec.moves.get(id).last = index;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  rec.stop = () => {
    rec.running = false;
    return { frames: rec.frames, slides: rec.slides, moves: [...rec.moves.values()] };
  };
}

// What broke, for one change. sidebar: 'open' or 'shut' when the tap was
// for the sidebar, so it may show but only ever move that way.
function brokenRules(run, { sidebar = null } = {}) {
  const broken = [];
  if (run.slides > 1) broken.push(`${run.slides} slides`);
  const byPart = new Map();
  for (const move of run.moves) byPart.set(move.part, [...(byPart.get(move.part) || []), move]);
  for (const [part, moves] of byPart) {
    moves.sort((a, b) => a.first - b.first);
    for (let i = 1; i < moves.length; i++) {
      if (moves[i].first > moves[i - 1].last + 1) broken.push(`${part} moved twice`);
    }
  }
  const sliding = run.frames.map((frame, i) => (frame.sliding ? i : -1)).filter(i => i >= 0);
  if (sliding.length) {
    const during = run.moves.filter(m => !m.part.includes('view-transition') && m.first <= sliding.at(-1) && m.last >= sliding[0]);
    for (const move of during) broken.push(`${move.part} moved during the slide`);
  }
  const edges = run.frames.map(frame => frame.sidebarEdge);
  if (!sidebar && Math.max(...edges) > TOLERANCE_PX) broken.push(`the sidebar showed (edge up to ${Math.max(...edges)}px)`);
  if (sidebar) {
    const direction = sidebar === 'open' ? 1 : -1;
    const back = edges.slice(1).filter((edge, i) => (edge - edges[i]) * direction < -TOLERANCE_PX);
    if (back.length) broken.push(`the sidebar stepped back (${edges.join(' ')})`);
  }
  const lifts = run.frames.map(frame => frame.chipLift).filter(lift => lift !== null);
  if (lifts.length && Math.max(...lifts) - Math.min(...lifts) > TOLERANCE_PX) {
    broken.push(`the rhymes chip slid into place (${lifts[0]}px to ${lifts.at(-1)}px)`);
  }
  // A sheet rises the whole way up over its slide: never more than half of
  // it in one frame, and never back down.
  const tops = run.frames.map(frame => frame.sheetTop).filter(top => top !== null);
  const travel = tops.length ? tops[0] - Math.min(...tops) : 0;
  const steps = tops.slice(1).map((top, i) => tops[i] - top);
  const path = tops.filter((top, i) => top !== tops[i - 1]).join(' ');
  if (steps.some(step => step > travel / 2)) broken.push(`the sheet jumped up (${path})`);
  if (steps.some(step => step < -TOLERANCE_PX)) broken.push(`the sheet stepped back (${path})`);
  return broken;
}

const { [engine]: browserType } = await loadPlaywright();
const browser = await browserType.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 430, height: 932 }, isMobile: true, hasTouch: true });
// Not a first visit: the quiet start hides the bar's buttons.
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
const pageErrors = [];
page.on('pageerror', error => {
  if (!/ResizeObserver loop/.test(error.message)) pageErrors.push(error.message);
});
await page.goto(siteUrl, { waitUntil: 'load' });
await page.waitForFunction(() => window.Sidebar && window.siteExtensions && document.body.classList.contains('signed-in'));
await page.waitForTimeout(2000);
await page.evaluate(installRecorder);

async function change(label, act, expect = {}) {
  await page.evaluate(() => window.screenRec.start());
  await act();
  await page.waitForTimeout(SETTLE_MS);
  const run = await page.evaluate(() => window.screenRec.stop());
  const broken = brokenRules(run, expect);
  check(broken.length === 0, `${label}${broken.length ? `: ${broken.join('; ')}` : ''}`);
}

// An extension's panel and bar buttons, as an extension would lend them.
const openPanel = () => page.evaluate(() => {
  const panel = document.createElement('div');
  panel.textContent = 'Panel';
  const buttons = document.createElement('div');
  buttons.style.height = '40px';
  window.siteExtensions.openSidePanel(panel);
  window.siteExtensions.openBottomBar(buttons);
});

console.log(`${engine} at ${siteUrl}${root ? ` from ${root}` : ''}`);
await change('an extension\'s panel opens, sidebar shut', openPanel);
await change('the panel shuts, its bar buttons go', () => page.evaluate(() => window.siteExtensions.closeSidePanel()));
await change('the notebook opens', () => page.locator('#notebook-btn').tap(), { sidebar: 'open' });
await change('a page picked in the notebook', () => page.locator('.lyrics-list-open').first().tap(), { sidebar: 'shut' });
await change('the rhymes, full screen', () => page.locator('#rhymes-chip').tap());
await change('back to the lyrics', () => page.evaluate(() => window.switchMobileTab('lyrics')));
await change('the Invite sheet slides up', () => page.locator('#invite-btn-panel').tap());
await page.locator('#invite-close').tap();
await page.waitForTimeout(SETTLE_MS);
await change('a new page, sidebar shut', () => page.locator('#create-btn').tap());
check(pageErrors.length === 0, `no page errors${pageErrors.length ? ` (${pageErrors.join(' | ')})` : ''}`);
await browser.close();

process.exit(failures.length ? 1 : 0);
