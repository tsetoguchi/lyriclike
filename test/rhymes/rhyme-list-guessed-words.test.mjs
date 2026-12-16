// The rhyme list reads a word the way the rhyme letters do. Before this, a
// writer could see "sayin" lettered A in the margin, tap it, and be told it
// was not in the word list. The words below are ones writers really tapped
// and got nothing for.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';

import rhymeCore from '../../rhyme-core.js';

const { buildRhymeIndex, findRhymes } = rhymeCore;
const REPO_ROOT = new URL('../../', import.meta.url);
const UNFILTERED = { englishWords: null, blocklist: new Set(), wordRanks: null };

let index;

before(async () => {
  const dictionary = JSON.parse(await readFile(new URL('cmudict.json', REPO_ROOT), 'utf8'));
  index = buildRhymeIndex(dictionary);
});

function perfectFor(word) {
  const results = findRhymes(index, word, UNFILTERED);
  assert.ok(results, `${word} got no rhymes`);
  return results.perfect;
}

describe('rhyme list for words the dictionary lacks', () => {
  it('reads a dropped g, with or without the apostrophe', () => {
    assert.ok(perfectFor('sayin').includes('playing'));
    assert.ok(perfectFor('achin').includes('making'));
    assert.ok(perfectFor("listenin'").length > 0);
  });

  it('reads a known word with an ending added', () => {
    assert.ok(perfectFor('snitches').includes('witches'));
    assert.ok(perfectFor('hooting').includes('shooting'));
  });

  it('reads two known words run together', () => {
    assert.ok(perfectFor('firelight').includes('night'));
  });

  it('reads a contraction typed without its apostrophe', () => {
    assert.ok(perfectFor('wasnt').length > 0);
    assert.ok(perfectFor('thats').includes('cats'));
    assert.ok(perfectFor('youre').length > 0);
  });

  it('keeps a real word its own sound when it looks like a contraction', () => {
    // "ill" is not "I'll", and "well" is not "we'll".
    assert.ok(perfectFor('ill').includes('hill'));
    assert.ok(!perfectFor('ill').includes('while'));
    assert.ok(perfectFor('well').includes('tell'));
    assert.ok(!perfectFor('well').includes('feel'));
  });

  it('does not list the word it stands for', () => {
    assert.ok(!perfectFor('sayin').includes('saying'));
    assert.ok(!perfectFor('wasnt').includes("wasn't"));
  });

  it('still says nothing for letters that are not a word', () => {
    assert.equal(findRhymes(index, 'hhhg', UNFILTERED), null);
    assert.equal(findRhymes(index, 'asdasdasd', UNFILTERED), null);
  });
});
