// The common-word tier is drawn first and in bold, so it must hold words.
// Found by the rhyme audit of 2026-12-12: "away" listed "da" 4th.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const words = JSON.parse(readFileSync(new URL('../../english-words.json', import.meta.url), 'utf8'));
const listed = new Set(words);

// Sounds and stray syllables, not words a lyric would rhyme on.
const NOT_WORDS = ['da', 'ba', 'de', 're', 'se', 'les', 'ne', 'di', 'tae', 'yi', 'te', 'hon', 'un', 'jun', 'chun'];

describe('english-words.json holds no stray syllables (audit 2026-12-12)', () => {
  for (const word of NOT_WORDS) {
    it(`"${word}" is not listed`, () => {
      assert.equal(listed.has(word), false);
    });
  }
});
