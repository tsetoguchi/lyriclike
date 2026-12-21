// press-state.js: a finger on a button marks it .is-pressing at once, and
// lifting, scrolling or wandering off lets go. styles.css gives each button
// a look: glass grows and lights up on the springs measured from iPhone
// recordings, and grows not at all under Reduce Motion.
//
//   node --test test/gestures/press-state.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals, readMotionMs } from '../support/motion.mjs';

const ROOT = new URL('../..', import.meta.url);
const read = path => readFileSync(new URL(path, ROOT), 'utf8');
const SOURCE = read('press-state.js');
const STYLES = read('styles.css');

function makeEl(selector, { disabled = false, ariaDisabled = null } = {}) {
  const classes = new Set();
  return {
    selector, disabled,
    getAttribute: name => (name === 'aria-disabled' ? ariaDisabled : null),
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
    },
  };
}

// A target inside `el`, as an icon or label inside a button would be.
function inside(el) {
  return { closest: list => (el && list.split(', ').includes(el.selector) ? el : null) };
}

function loadAsWindow() {
  const handlers = { doc: {}, win: {} };
  const context = {
    document: {
      addEventListener: (type, handler) => {
        handlers.doc[type] = handler;
      },
    },
    addEventListener: (type, handler) => {
      handlers.win[type] = handler;
    },
    Math,
    ...motionGlobals,
  };
  vm.runInNewContext(SOURCE, context, { filename: 'press-state.js' });
  return handlers;
}

function down(el, { x = 100, y = 700, pointerType = 'touch', pointerId = 1 } = {}) {
  return { target: inside(el), clientX: x, clientY: y, pointerType, pointerId };
}

describe('a finger on a button', () => {
  it('marks the rhymes chip pressed on touch down, before any timer', () => {
    const { doc } = loadAsWindow();
    const chip = makeEl('.rhymes-chip');
    doc.pointerdown(down(chip));
    assert.equal(chip.classList.contains('is-pressing'), true);
  });

  it('lets go when the finger lifts, is cancelled, or the page scrolls', () => {
    for (const end of [['win', 'pointerup'], ['win', 'pointercancel'], ['win', 'touchend'], ['win', 'touchcancel'], ['doc', 'scroll']]) {
      const handlers = loadAsWindow();
      const row = makeEl('.lyrics-list-item');
      handlers.doc.pointerdown(down(row));
      handlers[end[0]][end[1]]({});
      assert.equal(row.classList.contains('is-pressing'), false, end[1]);
    }
  });

  it('stays through a small wobble and lets go past 10px, a scroll', () => {
    const { doc } = loadAsWindow();
    const word = makeEl('.rhyme-word');
    doc.pointerdown(down(word, { x: 100, y: 700 }));
    doc.pointermove({ pointerId: 1, clientX: 106, clientY: 706 });
    assert.equal(word.classList.contains('is-pressing'), true);
    doc.pointermove({ pointerId: 1, clientX: 100, clientY: 711 });
    assert.equal(word.classList.contains('is-pressing'), false);
  });

  it('ignores another finger moving', () => {
    const { doc } = loadAsWindow();
    const sw = makeEl('.bar-switches > .toggle-btn');
    doc.pointerdown(down(sw));
    doc.pointermove({ pointerId: 2, clientX: 400, clientY: 100 });
    assert.equal(sw.classList.contains('is-pressing'), true);
  });

  it('leaves mouse presses, disabled buttons and other elements alone', () => {
    const { doc } = loadAsWindow();
    const chip = makeEl('.rhymes-chip');
    doc.pointerdown(down(chip, { pointerType: 'mouse' }));
    assert.equal(chip.classList.contains('is-pressing'), false);
    const off = makeEl('.sidebar-item', { disabled: true });
    doc.pointerdown(down(off));
    assert.equal(off.classList.contains('is-pressing'), false);
    const ariaOff = makeEl('.sidebar-item', { ariaDisabled: 'true' });
    doc.pointerdown(down(ariaOff));
    assert.equal(ariaOff.classList.contains('is-pressing'), false);
    const other = makeEl('.lyrics-area');
    doc.pointerdown(down(other));
    assert.equal(other.classList.contains('is-pressing'), false);
  });

  it('presses one button at a time', () => {
    const { doc } = loadAsWindow();
    const first = makeEl('.sidebar-item');
    const second = makeEl('.bar-places > .toggle-btn');
    doc.pointerdown(down(first));
    doc.pointerdown(down(second, { pointerId: 2 }));
    assert.equal(first.classList.contains('is-pressing'), false);
    assert.equal(second.classList.contains('is-pressing'), true);
  });
});

describe('press looks in the styles', () => {
  const pressable = SOURCE.match(/const PRESSABLE = \[([\s\S]*?)\]\.join/)[1]
    .match(/'([^']+)'/g).map(s => s.slice(1, -1));
  const section = STYLES.slice(STYLES.indexOf('/* ── Press states ──'), STYLES.indexOf('/* ── Reduced motion ──'));
  const TOKENS = read('tokens.css');
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const curve = name => TOKENS.match(new RegExp(`--${name}: linear\\(([^)]+)\\)`))[1].split(',').map(Number);

  it('gives every pressable button a look, and drops iOS\'s grey tap box', () => {
    for (const selector of pressable) {
      assert.match(section, new RegExp(`${escape(selector)}\\.is-pressing`), `${selector} has no .is-pressing look`);
      assert.ok(section.includes(`${selector},`) || section.includes(`${selector} {`), `${selector} keeps the grey tap box`);
    }
  });

  it('grows glass the moment a finger lands, not over the hold', () => {
    assert.match(section, /--duration-press-now: var\(--duration-glass-press\)/);
    assert.doesNotMatch(section, /var\(--duration-hold\)/);
    // The hold itself is unchanged: the scripts still wait it out.
    assert.match(read('rhymes-close.js'), /PEEK_HOLD_TOKEN = '--duration-hold'/);
    assert.match(read('switch-name-hold.js'), /HOLD_TOKEN = '--duration-hold'/);
  });

  it('times every glass button\'s scale from the swapping press tokens', () => {
    const css = STYLES.replace(/\/\*[\s\S]*?\*\//g, '');
    const timed = [...css.matchAll(/([^{};]*)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /scale var\(--duration-press-now\) var\(--ease-press-now\)/.test(body))
      .map(([, selector]) => selector);
    const glass = ['.rhymes-chip', '.rhymes-close-btn', '.corner-pill .toggle-btn', '.page-meta .toggle-btn',
      '.bar-switches > .toggle-btn', '.bar-places > .toggle-btn', '.bar-switches,', '[data-glass-press]'];
    for (const selector of glass) {
      assert.ok(timed.some(rule => rule.includes(selector)), `${selector} has no timed scale`);
    }
  });

  it('presses on Spring(0.15, no bounce) and lets go on Spring(0.26, bounce 0.29), as measured', () => {
    const press = curve('ease-glass-press');
    assert.equal(press.at(-1), 1);
    assert.ok(press.every((v, i) => i === 0 || v >= press[i - 1]), 'the press never turns back');
    const reshape = curve('ease-glass-reshape');
    assert.equal(reshape.at(-1), 1);
    const peak = Math.max(...reshape);
    assert.ok(peak > 1.03 && peak < 1.05, `peak ${peak}: Notes overshoots 4%`);
    assert.ok(readMotionMs('--duration-glass-reshape') <= 300, 'settles by the 300ms fold cap');
  });

  it('starts each spring as a cubic-bezier, for Safari before 17.2', () => {
    const main = TOKENS.slice(TOKENS.indexOf(':root {'), TOKENS.indexOf('@supports (transition-timing-function: linear(0, 1))'));
    assert.match(main, /--ease-glass-press: cubic-bezier\(/);
    assert.match(main, /--ease-glass-reshape: cubic-bezier\(/);
    // A linear() a transition reads would drop that whole transition there.
    const unguarded = [...main.matchAll(/--([\w-]+): linear\(/g)].map(m => m[1])
      .filter(name => STYLES.includes(`var(--${name})`));
    assert.deepEqual(unguarded, []);
  });

  it('grows nothing under Reduce Motion', () => {
    const reduced = TOKENS.slice(TOKENS.indexOf('@media (prefers-reduced-motion: reduce)'));
    const grows = [...new Set(TOKENS.match(/--glass-grow-[\w-]+(?=:)/g))];
    for (const name of grows) assert.match(reduced, new RegExp(`${name}: 1;`), `${name} still grows`);
    const scales = [...STYLES.matchAll(/\bscale: ([^;]+);/g)].map(m => m[1])
      .filter(value => value !== 'none' && value !== '1' && !value.startsWith('var(--glass-grow-'));
    assert.deepEqual(scales, [], 'a scale outside the grow tokens would move under Reduce Motion');
  });
});
