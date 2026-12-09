// Motion timing: every transition and animation takes its length from
// tokens.css, and the tokens stay inside the ranges apps use (Material 3's
// motion scale, Apple's default iOS timing). The folds stay inside the
// 200-300ms an expand takes, and fold away quicker than they unroll.
//
//   node --test test/motion-tokens.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const COMMENT = /\/\*[\s\S]*?\*\//g;
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const STYLE_FILES = ['styles.css', 'tokens.css', 'rhymes/rhymes.css', 'tools/rhymes/page.css'];
const TOKENS = read('tokens.css');

// A raw time is fine only where it is not a length anyone sees.
const ALLOWED_RAW = new Set([
  '0s',     // visibility flips at the start or end of a fade
  '0.01ms', // reduce-motion turns every transition off
]);
// Named animations that keep their own length, and why.
const ALLOWED_ANIMATIONS = new Map([
  ['gift-shake', 'a one-off wobble that dies down; its swings set its length'],
]);

function msOf(value) {
  const amount = parseFloat(value);
  return value.trim().endsWith('ms') ? amount : amount * 1000;
}

function tokenMs(name) {
  const match = TOKENS.match(new RegExp(`${name}:\\s*([\\d.]+m?s)`));
  assert.ok(match, `${name} is missing from tokens.css`);
  return msOf(match[1]);
}

function constMs(path, name) {
  const match = read(path).match(new RegExp(`const ${name} = (\\d+);`));
  assert.ok(match, `${name} is missing from ${path}`);
  return Number(match[1]);
}

function rawTimings() {
  const found = [];
  for (const file of STYLE_FILES) {
    const css = read(file).replace(COMMENT, '');
    const declaration = /(transition|animation)(-duration|-delay)?\s*:([^;}]*)/g;
    for (const match of css.matchAll(declaration)) {
      const value = match[3];
      if (/\binfinite\b/.test(value)) continue; // a loading pulse, not a move
      const name = value.trim().split(/\s+/)[0];
      if (ALLOWED_ANIMATIONS.has(name)) continue;
      for (const raw of value.match(/(?<![\w-])\d*\.?\d+m?s\b/g) || []) {
        if (!ALLOWED_RAW.has(raw)) found.push(`${file}: ${match[0].replace(/\s+/g, ' ').trim()}`);
      }
    }
  }
  return found;
}

describe('motion timing', () => {
  it('takes every transition and animation length from a token', () => {
    assert.deepEqual(rawTimings(), []);
  });

  it('keeps each token inside the range apps use', () => {
    const ranges = {
      '--duration-fast': [100, 200],
      '--duration-base': [150, 250],
      '--duration-hover': [100, 200],
      '--duration-slow': [200, 350],
      '--duration-flash': [300, 500],
      '--duration-glide': [300, 500],
    };
    for (const [name, [low, high]] of Object.entries(ranges)) {
      const ms = tokenMs(name);
      assert.ok(ms >= low && ms <= high, `${name} is ${ms}ms, outside ${low}-${high}ms`);
    }
  });

  it('unrolls a notebook group within 300ms and folds it quicker', () => {
    const spread = constMs('notebook-list.js', 'ROLL_SPREAD_MS');
    const open = tokenMs('--duration-base') + spread;
    const close = tokenMs('--duration-fast') + spread;
    assert.ok(open <= 300, `unroll takes up to ${open}ms`);
    assert.ok(close < open);
    assert.ok(constMs('notebook-list.js', 'ROLL_DONE_MS') >= open, 'clean-up must wait for the roll');
  });

  it('unrolls a rhyme group within 300ms and folds it quicker', () => {
    const line = tokenMs('--duration-fast');
    const open = line + constMs('app.js', 'GROUP_ROLL_SPREAD_MS');
    const close = line + constMs('app.js', 'GROUP_FOLD_SPREAD_MS');
    assert.ok(open <= 300, `unroll takes up to ${open}ms`);
    assert.ok(close < open);
  });

  it('keeps the sheet settle in step with its CSS', () => {
    assert.equal(constMs('sheet-drag.js', 'SETTLE_MS'), tokenMs('--duration-slow'));
  });
});
