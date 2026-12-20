// The margins measure each line in a hidden copy. That copy must wrap every
// line exactly as the words on screen do, or the marks below slide a row.
//
//   node --test "test/editor/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const APP = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');

describe('the hidden line measure', () => {
  it('opens each line with a word joiner, which is no place to wrap', () => {
    assert.match(APP, /const LINE_START_MARK = '\\u2060';/);
  });

  it('never opens a line with a zero-width space', () => {
    // A link too long for one row wrapped after it, so that line measured a
    // row too tall and every rhyme letter under it sat a row low.
    assert.doesNotMatch(APP, /<span data-ln[^>]*>\\u200b/);
  });
});
