// The rhyme panel's "Look up any word" box. It shows rhymes for a word that
// is not in the lyrics, never changes the lyrics, and gives the panel back
// to the lyrics as soon as the writer picks a word there again.
//
//   node --test test/rhymes/rhyme-word-lookup.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

function readFile(name) {
  return readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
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

describe('picked word while looking up', () => {
  it('dims the lyric highlighter while the panel shows a looked-up word', () => {
    assert.match(functionBody(app, 'setLookedUpWord'), /classList\.toggle\('is-looking-up', word !== ''\)/);
    for (const name of ['showLookedUpRhymes', 'showPickedAgain', 'clearLookup']) {
      assert.match(functionBody(app, name), /setLookedUpWord\(/, `${name} should go through setLookedUpWord`);
    }
    const assignments = app.match(/(?<!let )\blookedUpWord = /g) || [];
    assert.equal(assignments.length, 1, 'only setLookedUpWord sets the word');
    assert.match(css, /#lyrics-highlight\.is-looking-up \.lyric-word\.highlight-word::before \{\s*opacity: 0\.35;/);
  });
});

describe('a selection inside one word', () => {
  const source = functionBody(app, 'wholeWordAround');
  const extract = functionBody(app, 'extractWordAtCursor');
  // eslint-disable-next-line no-new-func
  const make = new Function('WORD_CHAR', `
    function wholeWordAround(text, start, end) ${source}
    function extractWordAtCursor(text, start, end) ${extract}
    return extractWordAtCursor;`);
  const extractWordAtCursor = make(/[a-zA-Z'‘’]/);
  const text = 'I walk alone into the night,\nthe city burns';

  it('grows to the whole word', () => {
    const at = text.indexOf('night');
    assert.equal(extractWordAtCursor(text, at, at + 3), 'night');
    assert.equal(extractWordAtCursor(text, at + 2, at + 4), 'night');
  });

  it('drops punctuation and space caught at the edges', () => {
    const at = text.indexOf('night');
    assert.equal(extractWordAtCursor(text, at - 1, at + 6), 'night');
  });

  it('leaves a selection across words as it was', () => {
    const at = text.indexOf('the night');
    assert.equal(extractWordAtCursor(text, at, at + 9), 'the night');
  });

  it('a caret still takes the word it sits in', () => {
    const at = text.indexOf('city') + 2;
    assert.equal(extractWordAtCursor(text, at, at), 'city');
  });
});
