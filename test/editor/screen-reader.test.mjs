// What a screen reader can reach in the editor: every rhyme is a button, the
// margins are left to the eye, and the marks they show are spoken instead.
//
//   node --test test/editor/screen-reader.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const { describeLine } = require('../../line-summary.js');

const APP = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');
const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');

describe('rhyme chips', () => {
  it('are buttons', () => {
    assert.match(APP, /`<button type="button" class="rhyme-word color-\$\{key\}/);
    assert.doesNotMatch(APP, /`<span class="rhyme-word color-/);
  });

  it('look as they did: no button border or grey text', () => {
    const rule = CSS.match(/\n\.rhyme-word \{([^}]*)\}/);
    assert.ok(rule, 'no .rhyme-word rule');
    assert.match(rule[1], /border:\s*0/);
    assert.match(rule[1], /color:\s*inherit/);
  });
});

describe('the meaning popup', () => {
  it('is a dialog named for its word', () => {
    assert.match(APP, /popup\.setAttribute\('role', 'dialog'\)/);
    assert.match(APP, /popup\.setAttribute\('aria-label', 'Meaning of ' \+ word\)/);
  });

  // Wherever focus is: a mouse leaves it on the chip, in the rhymes panel.
  it('closes on Escape before anything else hears it', () => {
    const start = APP.indexOf('function closeDefinitionOnEscape');
    assert.ok(start > 0, 'no closeDefinitionOnEscape');
    const listener = APP.slice(start, start + 400);
    assert.match(listener, /'Escape'/);
    assert.match(listener, /stopPropagation\(\)/);
    assert.match(listener, /closeDefinition\(\)/);
    assert.match(listener, /\}, true\);/);
  });
});

describe('the margins', () => {
  for (const id of ['syllable-gutter', 'rhyme-scheme-gutter']) {
    it(`#${id} is hidden from screen readers`, () => {
      const tag = HTML.match(new RegExp(`<div[^>]*id="${id}"[^>]*>`));
      assert.ok(tag, `no #${id}`);
      assert.match(tag[0], /aria-hidden="true"/);
    });
  }

  it('are spoken through a polite live line', () => {
    const tag = HTML.match(/<p[^>]*id="line-summary"[^>]*>/);
    assert.ok(tag, 'no #line-summary');
    assert.match(tag[0], /aria-live="polite"/);
    assert.match(tag[0], /class="visually-hidden"/);
  });
});

describe('describeLine', () => {
  const shown = { syllablesShown: true, lettersShown: true };

  it('says the count and the letter', () => {
    assert.equal(describeLine({ lineNumber: 1, syllables: 8, letter: 'A', ...shown }),
      'Line 1: 8 syllables, rhyme A');
  });

  it('says one syllable, not one syllables', () => {
    assert.equal(describeLine({ lineNumber: 2, syllables: 1, letter: 'B', ...shown }),
      'Line 2: 1 syllable, rhyme B');
  });

  it('says when a line rhymes with nothing', () => {
    assert.equal(describeLine({ lineNumber: 3, syllables: 6, letter: '', ...shown }),
      'Line 3: 6 syllables, no rhyme yet');
  });

  it('says a line in brackets is not counted', () => {
    assert.equal(describeLine({ lineNumber: 1, syllables: 0, letter: '', ...shown }),
      'Line 1: not counted');
  });

  it('leaves out what the writer has switched off', () => {
    assert.equal(describeLine({ lineNumber: 4, syllables: 7, letter: 'A',
      syllablesShown: false, lettersShown: true }), 'Line 4: rhyme A');
    assert.equal(describeLine({ lineNumber: 4, syllables: 7, letter: 'A',
      syllablesShown: true, lettersShown: false }), 'Line 4: 7 syllables');
  });

  it('says nothing for an empty line, or with both marks off', () => {
    assert.equal(describeLine({ lineNumber: 5, syllables: 0, letter: '', blank: true, ...shown }), '');
    assert.equal(describeLine({ lineNumber: 5, syllables: 7, letter: 'A',
      syllablesShown: false, lettersShown: false }), '');
  });
});
