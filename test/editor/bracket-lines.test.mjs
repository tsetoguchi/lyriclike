// A line in brackets, such as [Intro], has no word to rhyme, so nothing is
// drawn beside it: no letter and no dash.
//
//   node --test test/editor/bracket-lines.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const RhymeCore = require('../../rhyme-core.js');
const LyricMarks = require('../../lyric-marks.js');
const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');

describe('a line in brackets', () => {
  it('has no rhyme letter', () => {
    const index = RhymeCore.buildRhymeIndex({ yeah: ['Y AE1'], call: ['K AO1 L'] });
    const lines = ['[Intro]', 'Yeah', 'call'];
    assert.equal(LyricMarks.schemeLetters(index, lines, lines.length)[0], '');
  });

  it('gets no dash in the editor or the preview', () => {
    for (const name of ['app.js', 'page-preview.js']) {
      assert.doesNotMatch(read(name), /&ndash;|'–'/, name);
    }
  });
});
