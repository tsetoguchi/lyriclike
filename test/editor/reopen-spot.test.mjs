// reopen-spot.js: coming back puts the writer at the same spot on the same
// page, with the same tab and word, unless it has been a long time.
//
//   node --test test/editor/reopen-spot.test.mjs

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const { spotToRestore, MAX_AGE_MS } = require('../../reopen-spot.js');

const NOW = 1_800_000_000_000;
const saved = { pageId: 'a', scrollTop: 640, tab: 'rhymes', word: 'night', at: NOW - 60_000 };

describe('spotToRestore', () => {
  it('puts back the scroll, tab and word for the same page', () => {
    assert.deepEqual(spotToRestore(saved, { pageId: 'a', nowMs: NOW }),
      { scrollTop: 640, tab: 'rhymes', word: 'night' });
  });

  it('does nothing for another page', () => {
    assert.equal(spotToRestore(saved, { pageId: 'b', nowMs: NOW }), null);
  });

  it('does nothing after the long gap, a fresh start', () => {
    assert.equal(spotToRestore({ ...saved, at: NOW - MAX_AGE_MS }, { pageId: 'a', nowMs: NOW }), null);
  });

  it('does nothing for a time in the future or no time at all', () => {
    assert.equal(spotToRestore({ ...saved, at: NOW + 1000 }, { pageId: 'a', nowMs: NOW }), null);
    assert.equal(spotToRestore({ ...saved, at: undefined }, { pageId: 'a', nowMs: NOW }), null);
  });

  it('keeps only the scroll when they came in on a word link', () => {
    assert.deepEqual(spotToRestore(saved, { pageId: 'a', nowMs: NOW, cameForWord: true }),
      { scrollTop: 640, tab: 'lyrics', word: '' });
  });

  it('stays on Lyrics when there is no word for the Rhymes tab', () => {
    assert.equal(spotToRestore({ ...saved, word: '' }, { pageId: 'a', nowMs: NOW }).tab, 'lyrics');
  });

  it('ignores a broken scroll or word', () => {
    const spot = spotToRestore({ ...saved, scrollTop: 'x', word: 5 }, { pageId: 'a', nowMs: NOW });
    assert.deepEqual(spot, { scrollTop: 0, tab: 'lyrics', word: '' });
  });

  it('does nothing with nothing kept', () => {
    assert.equal(spotToRestore(null, { pageId: 'a', nowMs: NOW }), null);
  });
});
