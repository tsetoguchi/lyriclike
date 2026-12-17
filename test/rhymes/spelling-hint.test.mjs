// When a tapped word is not in the word list, the rhyme panel offers the
// closest common word that has rhymes. The misspellings below are ones
// writers really tapped and got nothing for.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';

import rhymeCore from '../../rhyme-core.js';

const { buildRhymeIndex, hasRhymeEntry, suggestSpelling } = rhymeCore;
const REPO_ROOT = new URL('../../', import.meta.url);

let rankedWords;
let index;

async function readRepoJson(relativePath) {
  return JSON.parse(await readFile(new URL(relativePath, REPO_ROOT), 'utf8'));
}

before(async () => {
  const [dictionary, words] = await Promise.all([
    readRepoJson('cmudict.json'),
    readRepoJson('english-words.json')
  ]);
  index = buildRhymeIndex(dictionary);
  rankedWords = words;
});

function suggest(word) {
  return suggestSpelling(word, rankedWords, (candidate) => hasRhymeEntry(index, candidate));
}

describe('spelling hint', () => {
  it('finds the word a writer meant', () => {
    assert.equal(suggest('proffesor'), 'professor');
    assert.equal(suggest('reverand'), 'reverend');
    assert.equal(suggest('thumder'), 'thunder');
    assert.equal(suggest('standding'), 'standing');
    assert.equal(suggest('alway'), 'always');
    assert.equal(suggest('agknoledge'), 'acknowledge');
    assert.equal(suggest('fictitial'), 'fictional');
  });

  it('counts two swapped letters as one slip', () => {
    assert.equal(suggest('awya'), 'away');
  });

  it('offers nothing for short scraps or keyboard mashing', () => {
    assert.equal(suggest('th'), null);
    assert.equal(suggest('asd'), null);
    assert.equal(suggest('hhhg'), null);
    assert.equal(suggest('asdasdasdasdasd'), null);
  });

  it('only offers a word that has rhymes', () => {
    assert.equal(suggestSpelling('proffesor', rankedWords, () => false), null);
  });
});

// A restored iPhone tab once ran a new app.js with an old rhyme-core.js that
// had no suggestSpelling, and every tap on a misspelled word threw.
describe('spelling hint with an old rhyme-core.js', () => {
  async function loadHintFunction(RhymeCore, rhymeIndex = {}) {
    const source = await readFile(new URL('app.js', REPO_ROOT), 'utf8');
    const match = source.match(/function suggestRhymingSpelling\(word\) \{[\s\S]*?\n\}/);
    assert.ok(match, 'suggestRhymingSpelling(word) not found at the top level of app.js');
    const body = match[0];
    return new Function('RhymeCore', 'rhymeIndex', 'blocklist', 'rankedEnglishWords',
      `${body}\nreturn suggestRhymingSpelling;`)(RhymeCore, rhymeIndex, new Set(), ['away']);
  }

  it('offers no hint instead of throwing', async () => {
    const oldCore = { normalizeWord: word => word, hasRhymeEntry: () => true };
    const suggestRhymingSpelling = await loadHintFunction(oldCore);
    assert.equal(suggestRhymingSpelling('awya'), null);
  });

  it('still offers the hint with the current rhyme-core.js', async () => {
    const suggestRhymingSpelling = await loadHintFunction(rhymeCore, index);
    assert.equal(suggestRhymingSpelling('awya'), 'away');
  });
});
