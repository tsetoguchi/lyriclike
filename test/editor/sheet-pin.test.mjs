// On a desktop the words start at one spot: opening or closing the rhymes
// panel, the first pause of a first visit or a gutter switch never moves
// them, and the sidebar slides without re-laying out the page.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CSS = read('styles.css');
const TOKENS = read('tokens.css');
const SIDEBAR = read('sidebar.js');

describe('the desktop sheet stays put', () => {
  const block = CSS.slice(CSS.indexOf('/* The sheet stays put.'));

  it('works its spot out from the window width and fixed widths only', () => {
    assert.match(TOKENS, /--sheet-text-pinned: \d+px;/);
    const left = block.slice(block.indexOf('--sheet-pin-gap:'), block.indexOf('--sheet-panel-left:'));
    assert.match(left, /100vw/);
    assert.doesNotMatch(left, /rhymes-closed|quiet/, 'the spot must not depend on what is open');
  });

  it('hands a hidden syllable gutter\'s width to the margin', () => {
    assert.match(block, /padding-left: calc\(max\(0px, var\(--sheet-pin-left\) - var\(--sheet-panel-left\)\)\n\s+\+ var\(--gutter-syllables\) - var\(--sheet-syllables\)\);/);
    assert.match(block, /\.lyrics-panel \{[\s\S]*?transition: none;/);
  });

  it('starts the title, notices and words at the left of the box', () => {
    assert.match(block, /\.page-notice,\n  \.page-sharing,\n  \.panel-header,\n  \.preview-sheet \{\n    margin-left: 0;/);
    assert.match(block, /\.lyrics-area \{\n    justify-content: flex-start;/);
  });

  it('never eases the page margin when the docked sidebar moves', () => {
    assert.match(block, /body\.sidebar-animate #app-content \{\n    transition: none;/);
  });

  it('slides the words with a transform when the sidebar must push them', () => {
    assert.match(SIDEBAR, /function slideSheetAcross\(changeLayout\)/);
    assert.match(SIDEBAR, /transform: `translateX\(\$\{moved\}px\)`/);
    assert.match(SIDEBAR, /isMotionReduced\(\)/);
    assert.match(SIDEBAR, /slideSheetAcross\(\(\) => document\.body\.classList\.toggle\('sidebar-open', isOpen\)\)/);
  });

  it('lets an empty bar hug its switches only where it has room', () => {
    const hug = CSS.slice(CSS.indexOf('/* With nothing on its right'));
    assert.match(hug, /@media \(min-width: 1200px\) \{\n  \.lyric-bar:not\(:has\(\.lyric-bar-actions > :not\(\[hidden\]\)\)\) \{\n    container-type: normal;\n    width: fit-content;/);
  });
});
