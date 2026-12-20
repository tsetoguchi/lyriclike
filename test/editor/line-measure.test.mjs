// The margins measure each line off the words drawn on screen. A hidden copy
// of the words wrapped some lines differently (a link in Firefox, a line
// ending in spaces), and every mark below such a line sat a row low.
//
//   node --test "test/editor/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const APP = read('app.js');
const HTML = read('index.html');
const CSS = read('styles.css');

const fn = (name) => {
  const start = APP.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists`);
  return APP.slice(start, APP.indexOf('\n}\n', start));
};

describe('measuring the lines for the margins', () => {
  it('has no hidden copy of the words left', () => {
    assert.doesNotMatch(HTML, /id="line-measure"/);
    assert.doesNotMatch(CSS, /#line-measure/);
    assert.doesNotMatch(APP, /line-measure|lineMeasureEl/);
  });

  it('draws the words before measuring them', () => {
    const body = fn('measureLineHeights');
    assert.ok(body.indexOf('renderHighlight();') !== -1);
    assert.ok(body.indexOf('renderHighlight();') < body.indexOf('drawnLineRows('));
  });

  it('counts each line\'s rows from the line drawn on screen', () => {
    assert.match(fn('measureLineHeights'), /highlightEl\.children\[i\]/);
    assert.match(fn('drawnLineRows'), /lineEl\.getClientRects\(\)/);
  });

  it('puts the letter after the last character that shows, not after hanging spaces', () => {
    assert.match(fn('drawnLineEnd'), /line\.replace\(TRAILING_SPACES, ''\)/);
    assert.match(APP, /const TRAILING_SPACES = \/\[ \\t\]\+\$\/;/);
  });

  it('remeasures a one-line edit off the same drawn line', () => {
    assert.match(fn('remeasureOneLine'), /highlightEl\.children\[changed\]/);
  });
});
