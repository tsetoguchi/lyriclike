// Checks every text-on-background pair the app draws, in both themes,
// straight from tokens.css. Prints WCAG 2.2 contrast and the APCA score.
// Text must reach 4.5:1; focus rings, field edges and the rhyme dots 3:1.
// Exits 1 if the light theme misses any. The dark theme is printed for
// comparison only: it ships as it is.
//
//   node tools/theme-contrast.mjs [--all]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../tokens.css', import.meta.url)), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

function block(selector) {
  const at = css.indexOf(selector + ' {');
  if (at < 0) throw new Error(`no ${selector} block in tokens.css`);
  const body = css.slice(at, css.indexOf('}', at));
  const out = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

const DARK = block(':root');
const LIGHT = { ...DARK, ...block(':root[data-theme="light"]') };

function resolve(tokens, value) {
  for (let i = 0; i < 10 && value.includes('var('); i++) {
    value = value.replace(/var\((--[\w-]+)\)/g, (_, name) => {
      if (!(name in tokens)) throw new Error(`unknown token ${name}`);
      return tokens[name];
    });
  }
  return value;
}

// ── Color parsing: hex, rgb(a), oklch, all to linear-free sRGB 0..1 + alpha.
function oklchToSrgb(L, C, H) {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((c) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055;
    return Math.min(1, Math.max(0, v));
  });
}

function parse(str) {
  str = str.trim();
  if (str === 'transparent') return { rgb: [0, 0, 0], a: 0 };
  let m = str.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return { rgb: [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), a: 1 };
  }
  m = str.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)$/);
  if (m) return { rgb: [m[1], m[2], m[3]].map((v) => v / 255), a: m[4] === undefined ? 1 : +m[4] };
  // The newer spelling, with spaces and a slash: rgb(255 255 255 / 0.12).
  m = str.match(/^rgb\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\s*\)$/);
  if (m) return { rgb: [m[1], m[2], m[3]].map((v) => v / 255), a: m[4] === undefined ? 1 : +m[4] };
  m = str.match(/^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\s*\)$/);
  if (m) return { rgb: oklchToSrgb(m[1] / 100, +m[2], +m[3]), a: m[4] === undefined ? 1 : +m[4] };
  throw new Error(`can't read color ${str}`);
}

const over = (top, bottom) => ({
  rgb: top.rgb.map((c, i) => c * top.a + bottom.rgb[i] * (1 - top.a)),
  a: 1,
});
// color-mix(in srgb, X p%, transparent) over a surface.
const mix = (color, pct) => ({ rgb: color.rgb, a: color.a * pct });

// A stack: the first entry is the opaque surface, each later one lies on it.
function layer(tokens, stack) {
  let base = null;
  for (const item of stack) {
    const c = typeof item === 'string' ? parse(resolve(tokens, `var(${item})`)) : item(tokens);
    base = base ? over(c, base) : c;
  }
  return base;
}

const lum = ({ rgb }) => {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const wcag = (fg, bg) => {
  const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// APCA-W3 0.0.98G-4g. Text on background; sign shows polarity.
function apca(fg, bg) {
  const y = ({ rgb }) => {
    const [r, g, b] = rgb.map((c) => c ** 2.4);
    let v = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
    return v < 0.022 ? v + (0.022 - v) ** 1.414 : v;
  };
  const yt = y(fg), yb = y(bg);
  if (Math.abs(yb - yt) < 0.0005) return 0;
  let s;
  if (yb > yt) {
    s = (yb ** 0.56 - yt ** 0.57) * 1.14;
    s = s < 0.1 ? 0 : s - 0.027;
  } else {
    s = (yb ** 0.65 - yt ** 0.62) * 1.14;
    s = s > -0.1 ? 0 : s + 0.027;
  }
  return Math.round(s * 1000) / 10;
}

const wash = (token, pctToken) => (t) => {
  const c = parse(resolve(t, `var(${token})`));
  return mix(c, parseFloat(resolve(t, `var(${pctToken})`)) / 100);
};

// [what, foreground stack, background stack, min ratio]
const TEXT = 4.5, UI = 3;
const PAIRS = [];
const add = (what, fg, bg, min = TEXT) => PAIRS.push({ what, fg, bg, min });

for (const s of ['--desk', '--paper-card', '--panel-card', '--panel-field', '--panel-fill', '--panel-fill-hover', '--bar-fill', '--switch-fill', '--switch-fill-strong']) {
  add(`ink on ${s}`, ['--ink'], [s]);
}
for (const s of ['--desk', '--paper-card', '--panel-card', '--panel-field', '--panel-fill', '--switch-fill']) {
  add(`faded ink on ${s}`, ['--ink-faded'], [s]);
}
add('ink on hover wash', ['--ink'], ['--desk', '--ink-wash-strong']);
add('ink on selected text', ['--ink'], ['--desk', '--selection']);
add('faded ink on hover wash', ['--ink-faded'], ['--desk', '--ink-wash-strong']);
add('panel button words on fill', ['--panel-button-ink'], ['--panel-card', '--panel-fill']);
add('panel button words on hover', ['--panel-button-ink'], ['--panel-card', '--panel-fill-hover']);
add('panel button words on strong', ['--panel-button-ink'], ['--panel-card', '--panel-fill-strong']);
add('panel button words on strong hover', ['--panel-button-ink'], ['--panel-card', '--panel-fill-strong-hover']);
add('bar words, off', ['--bar-ink-off'], ['--bar-fill']);
add('bar words, on', ['--bar-ink-on'], ['--bar-chip']);
add('bar words, hover', ['--bar-ink-on'], ['--bar-fill', '--bar-chip-hover']);
add('amber words on page', ['--accent'], ['--desk']);
add('amber words on card', ['--accent'], ['--paper-card']);
add('amber words on active page tint', ['--accent'], ['--desk', '--accent-wash']);
add('picked word (its letters on its box)', ['--picked-ink'], ['--desk', '--picked-fill']);
add('words on solid amber', ['--on-accent'], ['--accent']);
add('danger words on page', ['--danger'], ['--desk']);
add('danger words on panel', ['--danger'], ['--panel-card']);
add('danger words on danger tint', ['--danger'], ['--panel-card', '--danger-bg']);
add('danger button words', ['--danger-text'], ['--panel-card', '--danger-tint']);
add('danger button words, hover', ['--danger-text'], ['--panel-card', '--danger-tint-hover']);
add('Google button words', ['--google-text'], ['--google-fill']);
add('Apple button words', ['--apple-text'], ['--apple-fill']);
for (let i = 0; i < 10; i++) add(`scheme letter ${i} on page`, [`--scheme-${i}`], ['--desk']);
for (const r of ['perfect', 'family', 'additive', 'subtractive', 'assonance', 'consonance']) {
  const tok = `--rhyme-${r}`;
  add(`ink on ${r} wash (focus)`, ['--ink'], ['--desk', wash(tok, '--mark-wash-focus')]);
  add(`${r} rhyme word on card`, [tok], ['--paper-card']);
  add(`${r} dot on panel`, [tok], ['--panel-card'], UI);
}
add('faded ink on faded wash', ['--ink-faded'], ['--desk', wash('--ink-faded', '--mark-wash-faded')]);
add('focus ring (amber) on page', ['--accent'], ['--desk'], UI);
add('focus ring (amber) on panel', ['--accent'], ['--panel-card'], UI);
add('switch-on rim', ['--desk', '--accent-border'], ['--desk'], UI);
// The chip is see-through, so it is judged lying on the glass it sits in.
add('phone bar switch, on chip vs page', ['--desk', '--glass-tint', '--bar-switch-on-fill'], ['--desk'], UI);
add('phone bar switch, icon on its chip', ['--bar-switch-on-ink'], ['--desk', '--glass-tint', '--bar-switch-on-fill'], UI);
add('phone bar switch, icon when off', ['--ink-faded'], ['--desk'], UI);
add('scrollbar thumb', ['--desk', '--scrollbar-thumb'], ['--desk'], UI);

function run(name, tokens) {
  const rows = PAIRS.map((p) => {
    const fg = layer(tokens, p.fg);
    const bg = layer(tokens, p.bg);
    const ratio = wcag(fg, bg);
    return { ...p, ratio, lc: apca(fg, bg), pass: ratio >= p.min };
  });
  const fails = rows.filter((r) => !r.pass);
  console.log(`\n${name}: ${rows.length} pairs, ${fails.length} fail`);
  const show = process.argv.includes('--all') ? rows : fails;
  for (const r of show) {
    console.log(
      `  ${r.pass ? 'ok  ' : 'FAIL'} ${r.ratio.toFixed(2).padStart(5)}:1 (need ${r.min})  APCA Lc ${String(r.lc).padStart(6)}  ${r.what}`,
    );
  }
  return fails.length;
}

run('Dark (for comparison, unchanged)', DARK);
const lightFails = run('Light', LIGHT);
process.exit(lightFails ? 1 : 0);
