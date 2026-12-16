// A narrow editor (a phone on its side) has no room for the three switch
// words, so the bar under the lyrics shows their icons instead.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('lyric bar on a narrow editor', () => {
  const block = CSS.slice(CSS.indexOf('@container lyric-bar (max-width: 500px)'));

  it('is a size container', () => {
    assert.match(CSS, /\.lyric-bar \{\n    container: lyric-bar \/ inline-size;/);
  });

  it('shows the icons and keeps the words for screen readers', () => {
    assert.ok(block.length > 0);
    assert.match(block, /\.lyric-bar \.nav-icon \{\n      display: block;/);
    assert.match(block, /\.lyric-bar-switches \.nav-label \{[^}]*clip-path: inset\(50%\)/);
    assert.doesNotMatch(block.slice(0, block.indexOf('\n  }\n')), /nav-label \{[^}]*display: none/);
  });

  it('names each switch in a tooltip', () => {
    for (const [id, title] of [['syllable-toggle', 'Syllables'], ['rhyme-scheme-toggle', 'Rhyme Scheme'], ['internal-rhyme-toggle', 'Internal Rhymes']]) {
      assert.match(HTML, new RegExp(`id="${id}" class="toggle-btn" title="${title}"`));
    }
  });
});
