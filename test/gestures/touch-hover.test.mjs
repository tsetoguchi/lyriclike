// iOS turns a lifted finger into a hover on whatever sits under it, and the
// hover stays. A peek at the phone rhymes (hold the chip, let go) left the
// rhyme group under the finger washed, and washed again on the next peek.
// The washes a finger can land on only show for a real mouse.
//
//   node --test test/gestures/touch-hover.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

const GUARDED = [
  '.rhyme-group-header:hover',
  '.rhyme-word:hover',
  '.show-more-btn:hover',
  '.word-chip:hover',
  '.sidebar-item:hover',
  '.lyrics-list-item:hover',
];

// Every rule as { selector, media: the @media preludes around it }.
function rules() {
  const found = [];
  const stack = [];
  let prelude = '';
  for (const ch of CSS) {
    if (ch === '{') {
      const head = prelude.trim().replace(/\s+/g, ' ');
      if (!head.startsWith('@')) {
        found.push({ selector: head, media: stack.filter(h => h.startsWith('@media')) });
      }
      stack.push(head);
      prelude = '';
    } else if (ch === '}') {
      stack.pop();
      prelude = '';
    } else if (ch === ';') {
      prelude = '';
    } else {
      prelude += ch;
    }
  }
  return found;
}

describe('washes a finger can land on', () => {
  const all = rules();

  for (const selector of GUARDED) {
    it(`shows ${selector} only for a real mouse`, () => {
      const matches = all.filter(rule => rule.selector.split(',').map(s => s.trim()).includes(selector));
      assert.ok(matches.length > 0, `${selector} is missing from styles.css`);
      for (const rule of matches) {
        assert.ok(rule.media.some(m => m.includes('(hover: hover)')), `${selector} has no (hover: hover) guard`);
      }
    });
  }
});
