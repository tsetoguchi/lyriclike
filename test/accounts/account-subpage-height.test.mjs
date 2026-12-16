// A sub-page of the phone account page (Change password, Send feedback,
// Delete account) covers the whole screen. As popups these boxes stop above
// the keyboard; as a page that left the account page showing below it while
// the keyboard went away. The page keeps the keyboard's room inside instead.
//
//   node --test test/accounts/account-subpage-height.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');
const PAGE_RULE = /\n {2}:is\(#password-overlay, #feedback-overlay, #delete-overlay\)\.is-page \{([^}]*)\}/;

describe('account sub-page', () => {
  const rule = CSS.match(PAGE_RULE);

  it('has its page rule', () => {
    assert.ok(rule, 'no .is-page rule');
  });

  it('reaches the bottom of the screen', () => {
    assert.match(rule[1], /\bbottom:\s*0;/);
  });

  it('keeps the keyboard room inside, so a field can scroll above it', () => {
    assert.match(rule[1], /padding:[^;]*var\(--keyboard-inset, 0px\)/);
  });

  it('scrolls a typed-in field up above the keyboard', () => {
    assert.match(CSS, /\.is-page :is\(input, textarea\) \{\s*scroll-margin-bottom:[^;]*var\(--keyboard-inset, 0px\)/);
  });
});
