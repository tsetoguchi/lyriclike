// Pronunciations the CMU dictionary gets wrong for American English, fixed in
// cmudict-fixes.json and written into cmudict.json by
// tools/apply-cmudict-fixes.mjs.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';

import rhymeCore from '../../rhyme-core.js';

const { buildRhymeIndex, findRhymes } = rhymeCore;
const REPO_ROOT = new URL('../../', import.meta.url);
const UNFILTERED = { englishWords: null, blocklist: new Set(), wordRanks: null };

async function readRepoJson(relativePath) {
  return JSON.parse(await readFile(new URL(relativePath, REPO_ROOT), 'utf8'));
}

let dictionary;
let fixes;
let englishWords;
let index;

before(async () => {
  [dictionary, fixes, englishWords] = await Promise.all([
    readRepoJson('cmudict.json'),
    readRepoJson('cmudict-fixes.json'),
    readRepoJson('english-words.json').then((words) => new Set(words))
  ]);
  index = buildRhymeIndex(dictionary);
});

describe('cmudict fixes', () => {
  it('are all written into cmudict.json', () => {
    for (const [word, pronunciations] of Object.entries(fixes)) {
      assert.deepEqual(dictionary[word], pronunciations, `${word}: run tools/apply-cmudict-fixes.mjs`);
    }
  });

  it('are all real words that rhyme lists can show', () => {
    for (const word of Object.keys(fixes)) {
      assert.ok(englishWords.has(word), `${word} is not in english-words.json`);
    }
  });

  it('rhyme beret, cachet and gourmet with day, on the last beat', () => {
    const perfect = findRhymes(index, 'day', UNFILTERED).perfect;
    for (const word of ['beret', 'cachet', 'gourmet', 'bidet', 'duvet']) {
      assert.ok(perfect.includes(word), `${word} should rhyme with day`);
    }
  });

  it('rhyme merlot and pinot with go', () => {
    const perfect = findRhymes(index, 'go', UNFILTERED).perfect;
    assert.ok(perfect.includes('merlot'));
    assert.ok(perfect.includes('pinot'));
  });

  it('no longer rhyme beret with merit or pinot with minute', () => {
    assert.ok(!findRhymes(index, 'merit', UNFILTERED).perfect.includes('beret'));
    assert.ok(!listAll(findRhymes(index, 'minute', UNFILTERED)).includes('pinot'));
  });
});

function listAll(results) {
  return Object.values(results).flat();
}
