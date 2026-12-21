// Counts the marks the editor screen draws, to keep visual noise down.
// Opens the signed-in editor (every /api answer is made up here, so nothing
// real is read or saved) on a phone and a desktop, dark and light, and
// walks every visible element and ::before/::after. It counts the distinct
// text colors, fills, borders, shadows, corner sizes, font sizes, weights,
// blurs and icons, and where each is used. Then it draws the screen to a
// picture and measures edge density: the share of pixels on a hard edge
// (Sobel), for the whole screen and the lyrics area. Fewer of each = calmer.
//
//   node tools/pixel-noise.mjs [--root .] [--engine chromium|firefox|webkit] [--json out.json] [--detail] [--exe path]
//
// --root serves the site's own files from that folder (serve-from-root.mjs).
// Needs playwright-core; point PLAYWRIGHT_CORE at the package folder if it
// isn't installed here, and --exe at a browser if its own build is missing.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { serveFromRoot } from './serve-from-root.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const siteUrl = option('--url', 'https://lyriclike.com/');
const engine = option('--engine', 'chromium');
const root = option('--root', null);
const jsonOut = option('--json', null);
const detail = args.includes('--detail');

async function loadPlaywright() {
  const from = process.env.PLAYWRIGHT_CORE;
  if (from) return import(pathToFileURL(`${from}/index.mjs`).href);
  return import('playwright-core');
}

const NOW = Date.now();
const BODY = [
  '[Verse 1]',
  'I left the porch light on for you',
  'A habit that I never knew',
  'The kettle hums a minor key',
  'And every chair still faces me',
  '',
  '[Chorus]',
  'So come back slow, come back late',
  'I kept the gate, I kept the gate',
  '',
].join('\n');
const PAGE = {
  id: 'p1', title: 'Porch Light', body: BODY,
  revision: 1, updated_at: NOW, created_at: NOW, share_count: 0, owner_name: 'Tester', role: 'owner', live: false,
};
const ACCOUNT = {
  id: 'u1', email: 'tester@example.com', name: 'Tester', avatar_url: null, has_password: true, providers: [],
  can_share: true, page_count: 1, page_limit: 5, people_limit: 3, limits_enforced: false,
  invite_pages_per_friend: 2, extension_script_url: null, reminders_on: false,
};

function answerApi(route, path) {
  const json = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  if (path === '/api/me') return json(ACCOUNT);
  if (path === '/api/me/invite') return json({ url: 'https://lyriclike.com/?invite=abc123', friends_joined: 0, max_friends: 5, pages_per_friend: 2 });
  if (path === '/api/lyrics') return json([{ id: PAGE.id, title: PAGE.title, updated_at: NOW, created_at: NOW, is_empty: 0, share_count: 0 }]);
  if (path === `/api/lyrics/${PAGE.id}`) return json(PAGE);
  return json({});
}

// Runs in the page: every visible box and its marks.
function inventory() {
  const vw = innerWidth, vh = innerHeight;
  const sets = {
    textColor: new Map(), fill: new Map(), border: new Map(), shadow: new Map(),
    radius: new Map(), fontSize: new Map(), fontWeight: new Map(), blur: new Map(), opacity: new Map(),
  };
  let icons = 0, boxes = 0, borderedBoxes = 0, shadowedBoxes = 0, filledBoxes = 0;
  const add = (set, key, where) => {
    if (!sets[set].has(key)) sets[set].set(key, new Set());
    sets[set].get(key).add(where);
  };
  const clear = c => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);
  const nameOf = el => {
    if (el.id) return `#${el.id}`;
    const cls = [...el.classList].slice(0, 2).join('.');
    let up = el.parentElement;
    while (up && !up.id) up = up.parentElement;
    return `${up ? `#${up.id} ` : ''}${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`;
  };
  const shown = el => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) return false;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    return true;
  };
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());

  const look = (el, cs, where) => {
    let drawn = false;
    if (!clear(cs.backgroundColor) || cs.backgroundImage !== 'none') {
      add('fill', cs.backgroundImage !== 'none' && cs.backgroundImage.includes('gradient') ? `gradient ${cs.backgroundColor}` : cs.backgroundColor, where);
      filledBoxes++; drawn = true;
    }
    let bordered = false;
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      const w = parseFloat(cs[`border${side}Width`]);
      if (w > 0 && cs[`border${side}Style`] !== 'none' && !clear(cs[`border${side}Color`])) {
        add('border', `${w}px ${cs[`border${side}Color`]} (${side.toLowerCase()})`, where);
        bordered = true;
      }
    }
    const ow = parseFloat(cs.outlineWidth);
    if (ow > 0 && cs.outlineStyle !== 'none' && !clear(cs.outlineColor)) { add('border', `outline ${ow}px ${cs.outlineColor}`, where); bordered = true; }
    if (bordered) { borderedBoxes++; drawn = true; }
    if (cs.boxShadow && cs.boxShadow !== 'none') { add('shadow', cs.boxShadow, where); shadowedBoxes++; drawn = true; }
    const bf = cs.backdropFilter || cs.webkitBackdropFilter;
    if (bf && bf !== 'none') add('blur', bf, where);
    if (drawn && cs.borderTopLeftRadius !== '0px') add('radius', cs.borderTopLeftRadius, where);
    const op = parseFloat(cs.opacity);
    if (op < 1 && op > 0) add('opacity', String(op), where);
    return drawn;
  };

  for (const el of document.querySelectorAll('body *')) {
    if (!shown(el)) continue;
    const cs = getComputedStyle(el);
    const where = nameOf(el);
    boxes++;
    if (el.tagName === 'svg' || el.tagName === 'IMG') icons++;
    // Words drawn see-through (the typing layer under the highlight) or
    // hidden for screen readers show nothing.
    if ((ownText(el) || el.matches('input, textarea, [contenteditable="true"]')) && !clear(cs.color) && !el.matches('.visually-hidden')) {
      add('textColor', cs.color, where);
      add('fontSize', cs.fontSize, where);
      add('fontWeight', cs.fontWeight, where);
    }
    look(el, cs, where);
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none') continue;
      if (parseFloat(ps.opacity) === 0 || ps.visibility === 'hidden') continue;
      if (ps.content !== '""' && ps.content !== "''") {
        add('textColor', ps.color, where + pseudo);
        add('fontSize', ps.fontSize, where + pseudo);
      }
      look(el, ps, where + pseudo);
    }
  }
  const out = { boxes, icons, filledBoxes, borderedBoxes, shadowedBoxes };
  for (const [k, m] of Object.entries(sets)) out[k] = Object.fromEntries([...m].map(([v, s]) => [v, [...s]]));
  const ed = document.querySelector('#editor, .editor, textarea, [contenteditable="true"]');
  const r = ed?.getBoundingClientRect();
  out.lyricsBox = r ? { x: Math.max(0, r.left), y: Math.max(0, r.top), w: Math.min(vw, r.right) - Math.max(0, r.left), h: Math.min(vh, r.bottom) - Math.max(0, r.top) } : null;
  return out;
}

// Runs in a blank page: Sobel edge share of a PNG, all and in a box.
async function edgeShare({ png, box, scale }) {
  const img = new Image();
  img.src = `data:image/png;base64,${png}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
  const T = 48; // a hard edge: a step about a fifth of black to white
  const count = (x0, y0, x1, y1) => {
    let edges = 0, all = 0;
    for (let y = Math.max(1, y0); y < Math.min(height - 1, y1); y++) {
      for (let x = Math.max(1, x0); x < Math.min(width - 1, x1); x++) {
        const p = y * width + x;
        const gx = lum[p - width + 1] + 2 * lum[p + 1] + lum[p + width + 1] - lum[p - width - 1] - 2 * lum[p - 1] - lum[p + width - 1];
        const gy = lum[p + width - 1] + 2 * lum[p + width] + lum[p + width + 1] - lum[p - width - 1] - 2 * lum[p - width] - lum[p - width + 1];
        if (Math.hypot(gx, gy) > T) edges++;
        all++;
      }
    }
    return all ? (edges / all) * 100 : 0;
  };
  const whole = count(0, 0, width, height);
  let outside = null;
  if (box) {
    // Everything but the lyrics: the chrome around the words.
    const [bx0, by0, bx1, by1] = [box.x, box.y, box.x + box.w, box.y + box.h].map(v => Math.round(v * scale));
    let edges = 0, all = 0;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (x >= bx0 && x < bx1 && y >= by0 && y < by1) continue;
        const p = y * width + x;
        const gx = lum[p - width + 1] + 2 * lum[p + 1] + lum[p + width + 1] - lum[p - width - 1] - 2 * lum[p - 1] - lum[p + width - 1];
        const gy = lum[p + width - 1] + 2 * lum[p + width] + lum[p + width + 1] - lum[p - width - 1] - 2 * lum[p - width] - lum[p - width + 1];
        if (Math.hypot(gx, gy) > T) edges++;
        all++;
      }
    }
    outside = all ? (edges / all) * 100 : 0;
  }
  return { whole, outside };
}

const COMBOS = [
  { name: 'phone dark', viewport: { width: 430, height: 932 }, mobile: true, theme: 'dark' },
  { name: 'phone light', viewport: { width: 430, height: 932 }, mobile: true, theme: 'light' },
  { name: 'desktop dark', viewport: { width: 1440, height: 900 }, mobile: false, theme: 'dark' },
  { name: 'desktop light', viewport: { width: 1440, height: 900 }, mobile: false, theme: 'light' },
];

const { [engine]: browserType } = await loadPlaywright();
const exe = option('--exe', null);
const browser = await browserType.launch({ headless: true, ...(exe ? { executablePath: exe } : {}) });
const origin = new URL(siteUrl).origin;
const results = {};

for (const combo of COMBOS) {
  const context = await browser.newContext({
    viewport: combo.viewport, isMobile: engine !== 'firefox' && combo.mobile, hasTouch: combo.mobile, deviceScaleFactor: 1,
    reducedMotion: 'reduce', colorScheme: combo.theme,
  });
  await context.addInitScript(theme => {
    localStorage.setItem('sample_seen', '1');
    localStorage.setItem('theme', theme);
  }, combo.theme);
  if (root) await serveFromRoot(context, siteUrl, root);
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return answerApi(route, url.pathname);
    return route.fallback();
  });
  const page = await context.newPage();
  await page.goto(siteUrl, { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.classList.contains('signed-in'));
  await page.waitForTimeout(2500);
  const inv = await page.evaluate(inventory);
  const png = (await page.screenshot()).toString('base64');
  const blank = await context.newPage();
  await blank.goto('about:blank');
  const edges = await blank.evaluate(edgeShare, { png, box: inv.lyricsBox, scale: 1 });
  results[combo.name] = { ...inv, edges };
  await context.close();
}
await browser.close();

const KEYS = ['textColor', 'fill', 'border', 'shadow', 'radius', 'fontSize', 'fontWeight', 'blur', 'opacity'];
const rows = [['', ...COMBOS.map(c => c.name)]];
for (const k of KEYS) rows.push([`distinct ${k}`, ...COMBOS.map(c => String(Object.keys(results[c.name][k]).length))]);
for (const k of ['boxes', 'icons', 'filledBoxes', 'borderedBoxes', 'shadowedBoxes']) rows.push([k, ...COMBOS.map(c => String(results[c.name][k]))]);
rows.push(['edge % whole', ...COMBOS.map(c => results[c.name].edges.whole.toFixed(2))]);
rows.push(['edge % outside lyrics', ...COMBOS.map(c => (results[c.name].edges.outside ?? NaN).toFixed(2))]);
const widths = rows[0].map((_, i) => Math.max(...rows.map(r => r[i].length)));
console.log(`engine: ${engine}`);
for (const r of rows) console.log(r.map((v, i) => (i ? v.padStart(widths[i]) : v.padEnd(widths[i]))).join('  '));
if (detail) {
  for (const c of COMBOS) {
    console.log(`\n== ${c.name}`);
    for (const k of KEYS) {
      console.log(`  ${k}:`);
      for (const [v, where] of Object.entries(results[c.name][k])) console.log(`    ${v}  <- ${where.slice(0, 6).join(', ')}${where.length > 6 ? ` +${where.length - 6}` : ''}`);
    }
  }
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(results, null, 2));
