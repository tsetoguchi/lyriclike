// "café" was read as "caf", so an accented word had no rhymes and the wrong
// syllable count.
//
//   node --test test/rhymes/accented-words.test.mjs

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const RhymeCore = createRequire(import.meta.url)('../../rhyme-core.js');

describe('a word with accents', () => {
  it('is looked up without them', () => {
    assert.equal(RhymeCore.normalizeWord('Café'), 'cafe');
    assert.equal(RhymeCore.normalizeWord('cafe\u0301'), 'cafe');
    assert.equal(RhymeCore.normalizeWord('you’re'), "you're");
  });

  it('counts as one word', () => {
    assert.equal(RhymeCore.countSyllablesForLine(null, 'corazón'), RhymeCore.countSyllablesForLine(null, 'corazon'));
    assert.equal(RhymeCore.countSyllablesForLine(null, 'café'), 2);
  });
});
