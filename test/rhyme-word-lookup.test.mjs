// The rhyme panel's "Look up any word" box. It shows rhymes for a word that
// is not in the lyrics, never changes the lyrics, and gives the panel back
// to the lyrics as soon as the writer picks a word there again.
//
//   node --test test/rhyme-word-lookup.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

function readFile(name) {
  return readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
}

function functionBody(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(open, i + 1);
  }
  throw new Error(`${name} has no end`);
}

const html = readFile('index.html');
const app = readFile('app.js');
const css = readFile('styles.css');

describe('rhyme word lookup', () => {
  it('sits in the rhymes panel as a labelled search box', () => {
    const panel = html.slice(html.indexOf('id="rhymes-panel"'), html.indexOf('id="rhyme-results"'));
    assert.match(panel, /<form class="rhyme-lookup" id="rhyme-lookup-form" role="search">/);
    assert.match(panel, /<input id="rhyme-lookup" class="panel-field" type="search"/);
    assert.match(panel, /aria-label="Look up any word"/);
  });

  it('empties when the writer picks a lyric word or opens another page', () => {
    for (const name of ['showPickedRhymes', 'showRhymesForWord', 'resetRhymesPanel']) {
      assert.match(functionBody(app, name), /clearLookup\(\);/, `${name} should empty the box`);
    }
  });

  it('keeps the looked-up word when the rhyme data arrives late', () => {
    assert.match(functionBody(app, 'refreshCurrentResults'), /shownRhymeWord\(\)/);
  });

  it('never writes into the lyrics', () => {
    const lookup = app.slice(app.indexOf('// ── Looking up a word'), app.indexOf('// ── Syllable counting'));
    assert.doesNotMatch(lookup, /textareaEl\.value\s*=/);
    assert.doesNotMatch(lookup, /setRangeText|execCommand/);
  });

  it('uses 16px type on a phone so iOS does not zoom in', () => {
    assert.match(css, /\.main\.show-rhymes \.rhyme-lookup \.panel-field[^{]*\{[^}]*font-size: var\(--text-callout\)/);
  });
});
