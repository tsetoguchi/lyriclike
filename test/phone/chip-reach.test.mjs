// Where the phone rhymes chip rests once the bar under it has gone. Scrolling
// sends the bar away, and the chip drops only part of the way, to a spot the
// thumb reaches without curling down to the screen's edge, clear of the home
// bar's swipe strip. With the keyboard up it still sits just over the keys.
//
//   node --test test/phone/chip-reach.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const TOKENS = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8');
const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

const CHIP = '.main.show-lyrics .rhymes-chip';
const SCROLLED = `body:not(.quiet-start):has(.bottom-nav.ducked, .bottom-nav.off-screen) ${CHIP}`;
const KEYBOARD = `body:not(.quiet-start):has(.bottom-nav.keyboard-up) ${CHIP}`;

function ruleBody(selector) {
  const at = CSS.indexOf(`${selector} {`);
  assert.ok(at >= 0, `no rule for ${selector}`);
  return { at, body: CSS.slice(at, CSS.indexOf('}', at)) };
}

describe('the phone rhymes chip with the bar away', () => {
  it('rests its middle a tenth of the way up, never on the home bar strip', () => {
    const token = TOKENS.match(/--chip-rest-low:([^;]+);/);
    assert.ok(token, 'no --chip-rest-low token');
    const value = token[1].replace(/\s+/g, ' ');
    assert.match(value, /max\(calc\(env\(safe-area-inset-bottom\) \+ var\(--space-3\)\)/);
    assert.match(value, /calc\(10vh - var\(--tap-target\) \/ 2\)/);
    // svh would be the truer screen, but iOS 15.0, which the app supports,
    // has none, and a unit it can't read would drop the chip's centering.
    assert.doesNotMatch(value, /svh|dvh/);
  });

  it('drops only to that spot while scrolling', () => {
    const { body } = ruleBody(SCROLLED);
    assert.match(body, /translate:\s*-50% calc\(var\(--space-3\) - var\(--chip-rest-low\)\);/);
  });

  it('still sits just over the keys while typing, whatever the scroll', () => {
    const scrolled = ruleBody(SCROLLED);
    const keyboard = ruleBody(KEYBOARD);
    assert.match(keyboard.body, /translate:\s*-50% 0;/);
    assert.ok(keyboard.at > scrolled.at, 'the keyboard rule must come last to win when both apply');
  });

  it('no rule drops the chip to the screen edge for a scroll any more', () => {
    assert.doesNotMatch(CSS, /\.bottom-nav\.keyboard-up, \.bottom-nav\.ducked/);
  });
});

describe('the "Rhymes hidden" note standing in for the chip', () => {
  // The two share one transition, timed from the press values. A value that is
  // never set drops the whole transition, and the note then jumps.
  it('has the press values that transition is timed from', () => {
    const rules = [...CSS.matchAll(/([^{}]+)\{\s*--duration-press-now: var\(--duration-glass-reshape\);/g)];
    const selectors = rules.map(rule => rule[1].split(',').map(one => one.trim()))
      .find(list => list.includes('.rhymes-chip'));
    assert.ok(selectors, 'no rule sets the press values on the chip');
    assert.ok(selectors.includes('.rhymes-button-note'));
  });
});
