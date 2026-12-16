// The example page names itself in the notebook: "Nobody Home" with an
// Example tag, not the Untitled drawn before it opened.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');

describe('example page in the notebook', () => {
  const storage = read('storage.js');
  const list = read('notebook-list.js');

  it('redraws the signed-out row when the example opens', () => {
    const show = storage.slice(storage.indexOf('function showSample()'), storage.indexOf('function isTourHoldingSample'));
    assert.match(show, /if \(window\.currentUser === null\) NotebookList\.load\(\);/);
  });

  it('tags the row as the example', () => {
    assert.match(storage, /^  isSampleShowing,$/m);
    assert.doesNotMatch(storage, /get isSampleShowing/);
    assert.match(list, /OpenPage\.isSampleShowing\(\) \? `<span class="lyrics-list-owner">\$\{EXAMPLE_TAG\}<\/span>`/);
    assert.match(list, /const EXAMPLE_TAG = 'Example';/);
  });

  it('teaches brackets in its first line', () => {
    assert.match(read('sample-verse.js'), /"\(Words in brackets don't count\.\)"/);
  });
});
