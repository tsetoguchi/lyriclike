// Takes the guide's computer screenshot from the running site, so it can be
// retaken whenever the editor changes. It opens the example verse on a fresh,
// signed-out visit (always dark), picks "light" (the word the guide's rhyme
// examples use, and one with all six kinds) and saves a 2x WebP under guide/.
// The phone's (guide/editor-phone.webp) is the real app in Apple's iPhone
// simulator, which a browser can't stand in for, so it isn't taken here.
//
//   node tools/guide-shots.mjs [--url https://lyriclike.com] [--check]
//
// --check retakes the shots and compares them with the saved ones instead of
// writing. It prints the share of pixels that differ and exits 1 past 0.05%.
// For a changed shot it also saves a diff picture (the saved shot, dimmed,
// with changed pixels in red) to the system temp folder and prints its path.
// Needs playwright-core and a Chromium Playwright has installed. Point
// PLAYWRIGHT_CORE at the package folder if it isn't installed here.
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SHOTS = [
  { file: 'guide/editor-desktop.webp', width: 1440, height: 900 }
];
const PICKED_WORD = 'light';
const SCALE = 2;
const WEBP_QUALITY = 0.9;
// Two runs on one machine differ by 0.00%. A one-line text change was 0.40%,
// so the bar sits well under that.
const MAX_DIFF = 0.0005;
// A pixel counts as changed when any channel moves more than this, so WebP
// noise between two encodes of the same picture isn't a change.
const CHANNEL_TOLERANCE = 24;
const SETTLE_MS = 1500;

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const urlAt = args.indexOf('--url');
const siteUrl = urlAt >= 0 ? args[urlAt + 1] : 'https://lyriclike.com/';
const repoRoot = new URL('../', import.meta.url);

async function loadPlaywright() {
  const from = process.env.PLAYWRIGHT_CORE;
  if (from) return import(pathToFileURL(`${from}/index.mjs`).href);
  return import('playwright-core');
}

async function takeShot(browser, { width, height }) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: SCALE, colorScheme: 'dark'
  });
  const page = await context.newPage();
  await page.goto(siteUrl);
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('tour_seen', '1');
    localStorage.setItem('sample_hint_seen', '1');
  });
  await page.reload();
  await page.click('#start-example-btn');
  await page.waitForFunction(() => document.getElementById('lyrics').value.includes('porch light'));
  // Picks a word the way a click does: caret inside it, then mouseup.
  await page.evaluate((word) => {
    const lyrics = document.getElementById('lyrics');
    const at = lyrics.value.indexOf(word) + 1;
    lyrics.focus();
    lyrics.setSelectionRange(at, at);
    lyrics.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  }, PICKED_WORD);
  await page.waitForFunction((word) => document.getElementById('selected-word').innerText === word,
    PICKED_WORD);
  // A first visit on a computer starts with the sidebar folded. The desktop
  // shot shows it open, since the guide points at the Notebook in it.
  if (await page.isVisible('#rail-open-btn')) {
    await page.click('#rail-open-btn');
    await page.waitForFunction(() => document.body.classList.contains('sidebar-open'));
  }
  // The blinking caret would make two runs differ.
  await page.evaluate(() => document.activeElement?.blur());
  await page.mouse.move(0, height - 1);
  await page.waitForTimeout(SETTLE_MS);
  const png = await page.screenshot();
  await context.close();
  return png;
}

// The browser does the WebP encoding and the pixel compare, so the script
// needs no image library.
async function withCanvas(browser, work, inputs) {
  const page = await browser.newPage();
  const result = await page.evaluate(work, inputs);
  await page.close();
  return result;
}

function toWebp(browser, png) {
  return withCanvas(browser, async ([pngBase64, quality]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${pngBase64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/webp', quality).split(',')[1];
  }, [png.toString('base64'), WEBP_QUALITY]);
}

function compare(browser, savedWebp, freshWebp) {
  return withCanvas(browser, async ([a, b, tolerance]) => {
    async function pixels(base64) {
      const img = new Image();
      img.src = `data:image/webp;base64,${base64}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    const [one, two] = await Promise.all([pixels(a), pixels(b)]);
    if (one.width !== two.width || one.height !== two.height) return { share: 1, diff: null };
    const out = new ImageData(one.width, one.height);
    let changed = 0;
    for (let i = 0; i < one.data.length; i += 4) {
      let moved = false;
      for (let c = 0; c < 3; c++) {
        if (Math.abs(one.data[i + c] - two.data[i + c]) > tolerance) { moved = true; break; }
      }
      if (moved) changed++;
      const dim = one.data[i] / 4;
      out.data.set(moved ? [255, 0, 0, 255] : [dim, dim, dim, 255], i);
    }
    const canvas = document.createElement('canvas');
    canvas.width = one.width;
    canvas.height = one.height;
    canvas.getContext('2d').putImageData(out, 0, 0);
    return {
      share: changed / (one.width * one.height),
      diff: changed ? canvas.toDataURL('image/png').split(',')[1] : null
    };
  }, [savedWebp.toString('base64'), freshWebp.toString('base64'), CHANNEL_TOLERANCE]);
}

const { chromium } = await loadPlaywright();
const browser = await chromium.launch();
let failed = false;
try {
  for (const shot of SHOTS) {
    const webp = Buffer.from(await toWebp(browser, await takeShot(browser, shot)), 'base64');
    const path = fileURLToPath(new URL(shot.file, repoRoot));
    if (checkOnly) {
      const { share, diff } = await compare(browser, await readFile(path), webp);
      const ok = share <= MAX_DIFF;
      failed ||= !ok;
      console.log(`${ok ? 'same' : 'CHANGED'}  ${shot.file}  ${(share * 100).toFixed(2)}% of pixels differ`);
      if (diff) {
        const diffPath = join(tmpdir(), basename(shot.file, '.webp') + '.diff.png');
        await writeFile(diffPath, Buffer.from(diff, 'base64'));
        console.log(`  diff: ${diffPath}`);
      }
    } else {
      await writeFile(path, webp);
      console.log(`wrote ${shot.file}  ${shot.width * SCALE}x${shot.height * SCALE}  ${Math.round(webp.length / 1024)} KB`);
    }
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
