// The Invite window opens as a sheet from under the screen on a phone. Its
// Copy button takes focus as it opens, and a plain focus() made WebKit scroll
// the dim to show the button, so the sheet jumped up whole and shook instead
// of sliding. tools/screen-change-check.mjs watches the slide itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const source = readFileSync(new URL('../../friend-invite.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function bodyOf(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in friend-invite.js`);
  const end = source.indexOf('\n  }\n', start);
  return source.slice(start, end);
}

describe('opening the Invite sheet', () => {
  it('focuses Copy without scrolling', () => {
    const open = bodyOf('openInviteDialog');
    assert.match(open, /copyButton\.focus\(\{ preventScroll: true \}\)/);
  });

  it('focuses nothing else that could scroll while it slides', () => {
    const open = bodyOf('openInviteDialog');
    const focuses = open.match(/\.focus\([^)]*\)/g) || [];
    for (const call of focuses) assert.match(call, /preventScroll: true/, call);
  });
});
