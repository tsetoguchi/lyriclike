// Turning syllables on or off slides the title only as far as it really
// moved. On the desk the header's box shifts while its padding keeps the
// title still; measuring the box made the title jump 56px and glide back.
//
//   node --test "test/editor/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const APP = readFileSync(new URL('../../app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const parts = APP.slice(APP.indexOf('const SYLLABLE_SLIDE_PARTS'), APP.indexOf('let syllableSlides'));
const open = APP.slice(APP.indexOf('function openSyllableGutter('), APP.indexOf('function toggleSyllables('));

describe('the syllable switch slides the title', () => {
  it('measures the header by its title, not its box', () => {
    assert.match(parts, /move: '\.panel-header', measure: '#lyrics-panel-title'/);
  });

  it('takes off what the lyrics area slide already carries', () => {
    assert.match(parts, /move: '\.panel-header'[^}]*carriedBy: '\.lyrics-area'/);
    assert.match(open, /const distance = moved\[index\] - \(carrier === -1 \? 0 : moved\[carrier\]\);/);
  });
});
