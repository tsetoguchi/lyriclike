// The type scale follows the reader's own text size. On iPhone and iPad the
// root font is the system body size from Settings; everywhere else it is
// 17px, the default, so every step is the px it always was.
//
//   node --test test/phone/dynamic-type.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const TOKENS = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');

const STEPS = {
  'text-caption-2': 11,
  'text-caption-1': 12,
  'text-footnote': 13,
  'text-subhead': 15,
  'text-callout': 16,
  'text-body': 17,
  'text-title-3': 20,
  'text-title-2': 22,
  'bar-text': 13,
  'text-panel-title': 18,
};

function htmlRules() {
  return [...CSS.matchAll(/(?:^|\n)\s*html \{([^}]*)\}/g)].map(match => match[1]);
}

describe('the root font', () => {
  it('is 17px where the system gives no size', () => {
    assert.ok(htmlRules().some(body => /font-size:\s*17px/.test(body)),
      'no html rule sets the 17px default');
  });

  it('leaves unsized text at the old 16px default', () => {
    assert.match(CSS, /\nbody \{[^}]*font-size:\s*calc\(16 \* var\(--type-unit\)\)/);
  });

  it('is the system body size on iPhone and iPad only', () => {
    const block = CSS.match(/@supports \(-webkit-touch-callout: none\) \{\s*html \{([^}]*)\}/);
    assert.ok(block, 'no iOS-only html rule');
    assert.match(block[1], /font:\s*-apple-system-body/);
    // The shorthand brings the system's line height; nothing should inherit it.
    assert.match(block[1], /line-height:\s*normal/);
  });
});

describe('the type scale', () => {
  for (const [name, px] of Object.entries(STEPS)) {
    it(`--${name} is ${px} type units`, () => {
      const pattern = new RegExp(`--${name}:\\s*calc\\(${px} \\* var\\(--type-unit\\)\\);`);
      assert.match(TOKENS, pattern);
    });
  }

  it('grows with the root and stops at one and a half times', () => {
    assert.match(TOKENS, /--type-unit:\s*min\(calc\(1rem \/ 17\), 1\.5px\);/);
  });

  it('lets the lyrics grow to twice the default', () => {
    assert.match(TOKENS, /--reading-unit:\s*min\(calc\(1rem \/ 17\), 2px\);/);
    assert.match(TOKENS, /--editor-font-size:\s*calc\(17 \* var\(--reading-unit\)\);/);
    assert.match(TOKENS, /--line-pitch:\s*calc\(28 \* var\(--reading-unit\)\);/);
  });

  it('keeps the phone lyrics at the same size, on a tighter pitch', () => {
    assert.doesNotMatch(CSS, /--editor-font-size:/);
    assert.match(CSS, /--line-pitch:\s*calc\(26 \* var\(--reading-unit\)\);/);
  });

  it('measures the lines again when the text size changes', () => {
    const app = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
    const start = app.indexOf('function watchTextSize()');
    const body = app.slice(start, app.indexOf('\n}\n', start));
    assert.match(CSS, /\.text-size-ruler \{[^}]*width:\s*1rem/);
    assert.match(body, /lastMeasuredWidth = null;\s*remeasureIfWidthChanged\(\);/);
    assert.match(app, /\nwatchTextSize\(\);/);
  });

  it('leaves no menu width in rem, which now means 17px', () => {
    assert.deepEqual(CSS.match(/:\s*[\d.]+rem;/g), [': 1rem;'], 'only the text size ruler');
  });
});

describe('the rhyme, guide and 404 pages', () => {
  const PAGE = readFileSync(new URL('../../tools/rhymes/page.css', import.meta.url), 'utf8');
  const BUILT = readFileSync(new URL('../../rhymes/rhymes.css', import.meta.url), 'utf8');

  it('count from the same 17px root, and the system size on iOS', () => {
    assert.match(PAGE, /html \{[^}]*font-size:\s*17px/);
    assert.match(PAGE, /@supports \(-webkit-touch-callout: none\) \{\s*html \{[^}]*font:\s*-apple-system-body/);
  });

  it('scale their own title step too', () => {
    assert.match(PAGE, /--text-title-1:\s*calc\(28 \* var\(--type-unit\)\);/);
  });

  it('ship the stylesheet the build copies', () => {
    assert.equal(BUILT, PAGE);
  });
});
