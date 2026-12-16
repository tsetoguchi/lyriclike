// The editor's rhyme panel names each group in a songwriter's words, with
// dots for how tight it is; the /rhymes/ pages keep the searched-for terms.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const { RHYME_TYPES } = require('../../rhyme-core.js');
const APP = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');

describe('plain rhyme names', () => {
  it('names every group plainly, tightest first', () => {
    assert.deepEqual(RHYME_TYPES.map(type => type.plainName),
      ['Perfect', 'Almost perfect', 'Extra sound', 'Dropped sound', 'Same vowel', 'Ending only']);
    assert.deepEqual(RHYME_TYPES.map(type => type.dots), [5, 4, 3, 2, 1, 1]);
    for (const type of RHYME_TYPES) assert.ok(type.plainDesc.endsWith('.'), type.key);
  });

  it('keeps the terms the rhyme pages use', () => {
    assert.deepEqual(RHYME_TYPES.map(type => type.name),
      ['Perfect', 'Family', 'Additive', 'Subtractive', 'Assonance', 'Consonance']);
  });

  it('the panel uses the plain names and dots, with no count', () => {
    assert.match(APP, /\.map\(\(\{ key, plainName, plainDesc, dots \}\) => buildGroupHtml\(key, plainName, plainDesc, results\[key\], dots\)\)/);
    assert.match(APP, /<span class="strength" aria-hidden="true">/);
    assert.doesNotMatch(APP, /formatGroupCount|GROUP_COUNT_CAP|class="count/);
  });

  it('an unknown word gets a friendly answer', () => {
    assert.match(APP, /No rhymes for this one yet/);
    assert.doesNotMatch(APP, /Word not found in dictionary/);
  });
});
