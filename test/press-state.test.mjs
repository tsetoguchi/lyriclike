// press-state.js: a finger on a button marks it .is-pressing at once, and
// lifting, scrolling or wandering off lets go. styles.css gives each button
// a look, and the held ones sink over the same 350ms their scripts wait.
//
//   node --test test/press-state.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { readMotionMs } from './support/motion.mjs';

const ROOT = new URL('..', import.meta.url);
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
  const pressable = SOURCE.match(/const PRESSABLE = \[([\s\S]*?)\]/)[1]
    .match(/'([^']+)'/g).map(s => s.slice(1, -1));
  const section = STYLES.slice(STYLES.indexOf('/* ── Press states ──'), STYLES.indexOf('/* ── Reduced motion ──'));

  it('gives every pressable button a look, and drops iOS\'s grey tap box', () => {
    for (const selector of pressable) {
      const pressed = new RegExp(`${selector.replace(/[.>]/g, m => `\\${m}`)}\\.is-pressing`);
      assert.match(section, pressed, `${selector} has no .is-pressing look`);
      assert.ok(section.includes(`${selector},`) || section.includes(`${selector} {`), `${selector} keeps the grey tap box`);
    }
  });

  it('sinks the held buttons over the hold their scripts wait', () => {
    const holdMs = readMotionMs('--duration-hold');
    const peek = Number(read('rhymes-close.js').match(/PEEK_HOLD_MS = (\d+)/)[1]);
    const name = Number(read('switch-name-hold.js').match(/const HOLD_MS = (\d+)/)[1]);
    assert.equal(holdMs, peek, 'the chip sinks over its peek hold');
    assert.equal(holdMs, name, 'a bar switch sinks over its name hold');
    assert.match(section, /--duration-press-now: var\(--duration-hold\)/);
  });

  it('times both held buttons\' scale from the press tokens', () => {
    const scaleTimed = /scale var\(--duration-press-now\) var\(--ease-press-now\)/g;
    assert.equal((STYLES.match(scaleTimed) || []).length, 2);
  });

  it('springs back with a small overshoot that settles by its duration', () => {
    const curve = read('tokens.css').match(/--ease-press-release: linear\(([^)]+)\)/)[1].split(',').map(Number);
    assert.equal(curve.at(-1), 1);
    const peak = Math.max(...curve);
    assert.ok(peak > 1 && peak < 1.02, `peak ${peak}`);
  });

  it('dims instead of sinking under Reduce Motion', () => {
    const reduced = section.slice(section.indexOf('@media (prefers-reduced-motion: reduce)'));
    assert.match(reduced, /scale: none;\s*opacity: var\(--press-dim\);/);
  });
});
