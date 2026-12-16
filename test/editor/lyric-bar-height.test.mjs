// The bar under the lyrics takes its height from a token, so a panel beside
// it can line its own footer up with the bar.
//
//   node --test test/editor/lyric-bar-height.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const TOKENS = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');

describe('--lyric-bar-height', () => {
  it('is 56px', () => {
    assert.match(TOKENS, /--lyric-bar-height:\s*56px;/);
  });

  it('sizes the bar buttons from a token', () => {
    assert.match(TOKENS, /--bar-button-height:\s*40px;/);
    const typed = CSS.match(/\.lyric-bar[^{]*\{[^}]*height:\s*40px/g);
    assert.equal(typed, null, 'a bar button still types 40px');
  });

  it('sets the bar height', () => {
    const bar = CSS.match(/\n {2}\.lyric-bar \{([^}]*)\}/);
    assert.ok(bar, 'no .lyric-bar rule');
    assert.match(bar[1], /min-height:\s*var\(--lyric-bar-height\)/);
  });
});
