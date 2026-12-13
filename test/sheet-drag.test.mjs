// sheet-drag.js: on a phone, a drag down on a word's meaning sheet follows
// the finger and closes it when let go far enough down or flicked; a short
// drag springs back, and a sheet scrolled into its text keeps its scroll.
// Let go, it moves on the shared spring (spring.js) from the finger's speed.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from './support/motion.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const SOURCE = read('sheet-drag.js');
// spring.js and swipe.js run first, as in index.html.
const SPRING_SOURCE = read('spring.js');
const SWIPE_SOURCE = read('swipe.js');
const SHEET_HEIGHT = 300;
const SLOW_MS = 1000;
const FRAME_MS = 1000 / 60;

class FakeClassList {
  constructor() {
    this.names = new Set();
  }

  add(name) {
    this.names.add(name);
  }

  remove(name) {
    this.names.delete(name);
  }

  contains(name) {
    return this.names.has(name);
  }
}

class FakeStyle {
  removeProperty(name) {
    delete this[name];
  }
}

// No Element.animate, so the spring steps by frame on the test's clock.
function makeElement() {
  return { style: new FakeStyle(), classList: new FakeClassList(), isConnected: true };
}

const offsetOf = el => (el.style.transform ? parseFloat(el.style.transform.match(/-?[\d.]+/)[0]) : 0);

// options: { isPhone, scrollTop, isCalm }
function load(options = {}) {
  const { isPhone = true, scrollTop = 0, isCalm = false } = options;
  const handlers = {};
  const sheet = makeElement();
  sheet.offsetHeight = SHEET_HEIGHT;
  sheet.scrollTop = scrollTop;
  const scrim = makeElement();
  const inside = { closest: selector => (selector === '.def-popup' ? sheet : null) };
  const state = { closed: 0 };
  const window = {
    isMobileView: () => isPhone,
    closeDefinition: () => {
      state.closed += 1;
      sheet.isConnected = false;
    },
  };
  const document = {
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
    querySelector: selector => (selector === '.def-overlay' ? scrim : null),
  };
  // One clock for events, performance.now() and the frames, as in a browser.
  const clock = { now: 0, frames: [] };
  const context = vm.createContext({
    window, document, String, Math,
    ...motionGlobals,
    isMotionReduced: () => isCalm,
    requestAnimationFrame: callback => clock.frames.push(callback),
    cancelAnimationFrame: id => { clock.frames[id - 1] = null; },
    performance: { now: () => clock.now },
  });
  vm.runInContext(SPRING_SOURCE, context);
  vm.runInContext(SWIPE_SOURCE, context);
  vm.runInContext(SOURCE, context);

  function runFrame() {
    const waiting = clock.frames;
    clock.frames = [];
    clock.now += FRAME_MS;
    for (const callback of waiting) if (callback) callback(clock.now);
    return waiting.filter(Boolean).length;
  }

  // Runs frames until nothing moves; returns the sheet's offset each frame.
  function runToRest(maxFrames = 600) {
    const offsets = [];
    for (let i = 0; i < maxFrames && runFrame() > 0; i++) offsets.push(offsetOf(sheet));
    return offsets;
  }

  // A drag from (0, 0) through moves to [dx, dy], evenly spread over `ms`,
  // let go at the last. Returns how many moves stopped the page scrolling.
  function drag(moves, ms = SLOW_MS, target = inside) {
    const touch = ([x, y]) => ({ clientX: x, clientY: y });
    const startedAt = clock.now;
    handlers.touchstart({ touches: [touch([0, 0])], target, timeStamp: startedAt });
    let prevented = 0;
    moves.forEach((move, i) => {
      clock.now = startedAt + (ms * (i + 1)) / moves.length;
      handlers.touchmove({
        touches: [touch(move)], timeStamp: clock.now, preventDefault: () => { prevented += 1; },
      });
    });
    const last = moves[moves.length - 1];
    handlers.touchend({ changedTouches: [touch(last)], timeStamp: clock.now });
    return prevented;
  }

  // Holds the finger at the last move, without letting go.
  function hold(moves) {
    const touch = ([x, y]) => ({ clientX: x, clientY: y });
    handlers.touchstart({ touches: [touch([0, 0])], target: inside, timeStamp: clock.now });
    for (const move of moves) {
      clock.now += 40;
      handlers.touchmove({ touches: [touch(move)], timeStamp: clock.now, preventDefault: () => {} });
    }
  }

  return { window, sheet, scrim, state, drag, hold, runToRest, handlers };
}

describe('isClosedAfterRelease', () => {
  it('closes past a third of the height', () => {
    const { window } = load();
    assert.equal(window.SheetDrag.isClosedAfterRelease({ dy: 101, elapsedMs: SLOW_MS, height: 300 }), true);
    assert.equal(window.SheetDrag.isClosedAfterRelease({ dy: 99, elapsedMs: SLOW_MS, height: 300 }), false);
  });

  it('closes on a fast flick down however short', () => {
    const { window } = load();
    assert.equal(window.SheetDrag.isClosedAfterRelease({ dy: 40, elapsedMs: 60, height: 300 }), true);
  });

  it('never closes on a drag up', () => {
    const { window } = load();
    assert.equal(window.SheetDrag.isClosedAfterRelease({ dy: -200, elapsedMs: 50, height: 300 }), false);
  });
});

describe('dragging the sheet', () => {
  it('follows the finger down and fades the dim to match', () => {
    const { sheet, scrim, hold } = load();
    hold([[0, 20], [0, 150]]);
    assert.equal(sheet.style.transform, 'translateY(150px)');
    assert.equal(scrim.style.opacity, '0.5');
  });

  it('gives only a little when pulled up', () => {
    const { sheet, hold } = load();
    hold([[0, 20], [0, -10], [0, -100]]);
    assert.ok(offsetOf(sheet) < 0 && offsetOf(sheet) > -100);
  });

  it('springs away and closes the meaning once there', () => {
    const { sheet, state, drag, runToRest } = load();
    drag([[0, 20], [0, 150]]);
    assert.equal(state.closed, 0);
    const offsets = runToRest();
    assert.ok(offsets.length > 1, 'it moves over frames, not at once');
    assert.ok(offsets.every((at, i) => i === 0 || at >= offsets[i - 1]), 'only ever down');
    assert.equal(state.closed, 1);
    assert.ok(SHEET_HEIGHT - offsetOf(sheet) < 1, 'gone off the bottom');
  });

  it('carries on at the finger\'s speed when flicked', () => {
    const slow = load();
    slow.drag([[0, 20], [0, 150]]);
    const flicked = load();
    flicked.drag([[0, 20], [0, 150]], 120);
    // One frame after letting go, the flicked sheet has gone further.
    assert.ok(flicked.runToRest(1)[0] > slow.runToRest(1)[0]);
  });

  it('springs back from a short drag and keeps no inline style', () => {
    const { sheet, scrim, state, drag, runToRest } = load();
    drag([[0, 20], [0, 60]]);
    const offsets = runToRest();
    assert.ok(offsets.length > 1);
    assert.ok(offsets.every(at => at >= 0), 'never lifts off the bottom');
    assert.equal(state.closed, 0);
    assert.equal(sheet.style.transform, undefined);
    assert.equal(scrim.style.opacity, undefined);
    // The opening slide stays off, so it does not play again.
    assert.equal(sheet.classList.contains('is-moved'), true);
  });

  it('is simply there with motion calmed', () => {
    const away = load({ isCalm: true });
    away.drag([[0, 20], [0, 150]]);
    assert.equal(away.state.closed, 1);
    const back = load({ isCalm: true });
    back.drag([[0, 20], [0, 60]]);
    assert.equal(back.sheet.style.transform, undefined);
  });

  it('leaves the sheet be while it springs', () => {
    const { handlers, sheet, drag } = load();
    drag([[0, 20], [0, 60]]);
    const target = { closest: () => sheet };
    handlers.touchstart({ touches: [{ clientX: 0, clientY: 0 }], target, timeStamp: 0 });
    let prevented = 0;
    handlers.touchmove({ touches: [{ clientX: 0, clientY: 90 }], timeStamp: 1, preventDefault: () => { prevented += 1; } });
    assert.equal(prevented, 0);
  });

  it('stops the page scrolling while it drags', () => {
    const { drag } = load();
    assert.equal(drag([[0, 20], [0, 60]]), 2);
  });

  it('leaves a sheet scrolled into its text to scroll', () => {
    const { sheet, state, drag, runToRest } = load({ scrollTop: 40 });
    assert.equal(drag([[0, 20], [0, 200]]), 0);
    runToRest();
    assert.equal(state.closed, 0);
    assert.equal(sheet.style.transform, undefined);
  });

  it('leaves a sideways swipe to the tabs and sidebar', () => {
    const { state, drag, runToRest } = load();
    assert.equal(drag([[30, 5], [200, 10]]), 0);
    runToRest();
    assert.equal(state.closed, 0);
  });

  it('ignores touches off the sheet', () => {
    const { state, drag, runToRest } = load();
    drag([[0, 20], [0, 200]], SLOW_MS, { closest: () => null });
    runToRest();
    assert.equal(state.closed, 0);
  });

  it('does nothing on a wide screen, where the meaning is a popup', () => {
    const { state, drag, runToRest } = load({ isPhone: false });
    assert.equal(drag([[0, 20], [0, 200]]), 0);
    runToRest();
    assert.equal(state.closed, 0);
  });
});
