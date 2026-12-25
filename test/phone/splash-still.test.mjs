// The splash is the first thing the iPhone app draws, a moment before iOS
// tells the page how tall the home bar's strip is. Anything on it placed by
// that height is drawn at 0 and then jumps (34px, seen 2026-12-26).
//
//   node --test test/phone/splash-still.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

const SPLASH_RULES = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, selector, body]) => ({ selector: selector.trim(), body }))
  .filter(rule => /#splash|\.splash-/.test(rule.selector));

describe('the splash', () => {
  it('places nothing by the safe area, which comes in after the first draw', () => {
    assert.ok(SPLASH_RULES.some(rule => rule.selector === '.splash-credit'), 'no .splash-credit rule');
    for (const { selector, body } of SPLASH_RULES) {
      assert.doesNotMatch(body, /safe-area-inset/, `${selector} would jump`);
    }
  });
});
