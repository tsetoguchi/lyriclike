// Light-theme text that sits on a tint, measured straight from tokens.css.
// A browser check (axe) only sees the chips it happens to draw, and never
// the hover tint, so the rhyme colours are checked on both here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const tokens = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const darkBlock = tokens.slice(tokens.indexOf(':root {'), tokens.indexOf(':root[data-theme="light"]'));
const lightBlock = tokens.slice(tokens.indexOf(':root[data-theme="light"]'));

function token(block, name) {
  const match = block.match(new RegExp('--' + name + ':\\s*([^;]+);'));
  assert.ok(match, 'missing --' + name);
  return match[1].trim();
}

// [r, g, b, alpha], each 0..1.
function parseColor(value) {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16) / 255).concat(1);
  const ok = value.match(/^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
  assert.ok(ok, 'cannot read colour ' + value);
  return oklchToRgb(Number(ok[1]) / 100, Number(ok[2]), Number(ok[3]), ok[4] === undefined ? 1 : Number(ok[4]));
}

function oklchToRgb(L, C, h, alpha) {
  const a = C * Math.cos(h * Math.PI / 180);
  const b = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
  const encode = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  return linear.map((c) => Math.min(1, Math.max(0, encode(Math.max(0, c))))).concat(alpha);
}

function over(top, bottom) {
  const alpha = top[3];
  return [0, 1, 2].map((i) => top[i] * alpha + bottom[i] * (1 - alpha)).concat(1);
}

function luminance([r, g, b]) {
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const RHYME_COLOURS = ['perfect', 'family', 'additive', 'subtractive', 'assonance', 'consonance'];

describe('light theme contrast', () => {
  const desk = parseColor(token(lightBlock, 'desk'));
  const chip = over(parseColor(token(lightBlock, 'ink-wash')), desk);
  const hovered = over(parseColor(token(lightBlock, 'ink-wash-strong')), desk);

  for (const name of RHYME_COLOURS) {
    it(name + ' rhyme words read on their chip, hovered too', () => {
      const ink = parseColor(token(lightBlock, 'rhyme-' + name));
      assert.ok(contrast(ink, chip) >= 4.5, name + ' on chip: ' + contrast(ink, chip).toFixed(2));
      assert.ok(contrast(ink, hovered) >= 4.5, name + ' on hover: ' + contrast(ink, hovered).toFixed(2));
    });
  }

  it('the picked word letters read on the picked word highlighter', () => {
    assert.equal(token(lightBlock, 'picked-fill'), 'var(--accent)');
    assert.equal(token(lightBlock, 'picked-ink'), 'var(--on-accent)');
    const ratio = contrast(parseColor(token(lightBlock, 'on-accent')), parseColor(token(lightBlock, 'accent')));
    assert.ok(ratio >= 4.5, ratio.toFixed(2));
  });

  it('the typing cursor on the picked word takes its letter color, not the highlighter\'s', () => {
    const styles = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const rule = styles.match(/#lyrics\.is-caret-on-pick \{([^}]*)\}/);
    assert.ok(rule, 'rule for the cursor on the picked word is missing');
    assert.match(rule[1], /caret-color: var\(--picked-ink\)/);
  });

  it('the rhymes panel word wears the highlighter in light mode', () => {
    const styles = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const rule = styles.match(/:root\[data-theme="light"\] \.selected-word-bar \.word \{([^}]*)\}/);
    assert.ok(rule, 'light rule for the panel word is missing');
    assert.match(rule[1], /background: var\(--picked-fill\)/);
    assert.match(rule[1], /color: var\(--picked-ink\)/);
  });
});

describe('dark theme contrast', () => {
  it('switched-off words in the bar keep a margin over 4.5:1', () => {
    const ratio = contrast(parseColor(token(darkBlock, 'bar-ink-off')), parseColor(token(darkBlock, 'bar-fill')));
    assert.ok(ratio >= 5, ratio.toFixed(2));
  });
});
