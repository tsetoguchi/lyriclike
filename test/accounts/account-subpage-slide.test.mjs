// A sub-page of the phone account page slides in once. Its slide in is a
// keyframe animation; if the open page also had a transform transition,
// WebKit would hold that transition back until the animation ended, then
// play it, and Change password (never hidden, so both could start) slid in
// twice. The slide out stays a transition on the closed page.
//
//   node --test test/accounts/account-subpage-slide.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');
const PAGES = ':is\\(#password-overlay, #feedback-overlay, #delete-overlay\\)';
const CLOSED_RULE = new RegExp(`\\n {2}${PAGES}\\.is-page \\{([^}]*)\\}`);
const OPEN_RULE = new RegExp(`\\n {2}${PAGES}\\.is-page\\.open \\{([^}]*)\\}`);

function transitionOf(body) {
  const found = body.match(/\btransition:([^;]*);/);
  return found ? found[1] : '';
}

describe('account sub-page slide', () => {
  const closed = CSS.match(CLOSED_RULE);
  const open = CSS.match(OPEN_RULE);

  it('has its rules', () => {
    assert.ok(closed, 'no closed .is-page rule');
    assert.ok(open, 'no .is-page.open rule');
  });

  it('slides in with its keyframes', () => {
    assert.match(open[1], /animation:\s*account-subpage-in\b/);
  });

  it('has no transform transition on the way in, so it slides once', () => {
    assert.doesNotMatch(transitionOf(open[1]), /\btransform\b/);
  });

  it('still slides out on a transform transition', () => {
    assert.match(transitionOf(closed[1]), /\btransform\b/);
  });
});
