// The words start under the head, so its measured height has to follow its
// padding too. The room for the corner pill is padding: watching only the
// content box left a new page's first lines hidden behind the title.
//
//   node --test "test/phone/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const HEAD = readFileSync(new URL('../../page-head.js', import.meta.url), 'utf8');

describe('the page head height', () => {
  it('is measured again when only its padding changes', () => {
    assert.match(HEAD, /new ResizeObserver\(fitToLayout\)\.observe\(headEl, \{ box: 'border-box' \}\);/);
  });
});
