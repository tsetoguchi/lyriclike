// The common-word tier is drawn first and in bold, so it must hold words.
// Found by the rhyme audit of 2026-12-12: "away" listed "da" 4th.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const words = JSON.parse(readFileSync(new URL('../english-words.json', import.meta.url), 'utf8'));
const COMMON_RANK_LIMIT = 5000;
const common = new Set(words.slice(0, COMMON_RANK_LIMIT));

// Sounds and stray syllables, not words a lyric would rhyme on.
const NOT_WORDS = ['da', 'ba', 'de', 're', 'se', 'les', 'ne', 'di', 'tae', 'yi', 'te', 'hon', 'un', 'jun', 'chun'];

describe('english-words.json common tier (audit 2026-12-12)', () => {
  for (const word of NOT_WORDS) {
    it(`"${word}" is not in the top ${COMMON_RANK_LIMIT}`, () => {
      assert.equal(common.has(word), false);
    });
  }
});
