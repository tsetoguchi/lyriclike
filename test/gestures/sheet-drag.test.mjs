// sheet-drag.js: on a phone, a drag down on a word's meaning sheet, or on a
// Share or Invite sheet, follows the finger and closes it when let go far
// enough down or flicked; a short drag springs back, and a sheet scrolled
// into its text keeps its scroll. Let go, it moves on the shared spring
// (spring.js) from the finger's speed.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it, mock } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';
import { loadMobileView } from '../support/mobile-view.mjs';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SOURCE = read('sheet-drag.js');
// spring.js and swipe.js run first, as in index.html.
const SPRING_SOURCE = read('spring.js');
const SWIPE_SOURCE = read('swipe.js');
const SHEET_HEIGHT = 300;
const SLOW_MS = 1000;
const FRAME_MS = 1000 / 60;
const CLOSE_WAIT_MS = motionGlobals.readMotionMs('--duration-slow');
const SCRIM = 'rgba(0, 0, 0, 0.66)';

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

// Set as the page's scripts do (style.transform = ...), cleared by CSS name.
class FakeStyle {
  removeProperty(name) {
    delete this[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())];
  }
}

// No Element.animate, so the spring steps by frame on the test's clock. Its
// opening slide is a CSS animation the sheet can skip to its end.
function makeElement() {
  const el = { style: new FakeStyle(), classList: new FakeClassList(), isConnected: true, skipped: 0 };
  el.getAnimations = () => [{ animationName: 'sheet-up', finish: () => { el.skipped += 1; } }];
  return el;
}

const offsetOf = el => (el.style.transform ? parseFloat(el.style.transform.match(/-?[\d.]+/)[0]) : 0);

// options: { kind: 'meaning' | 'popup', isPhone, scrollTop, isCalm }
function load(options = {}) {
  const { kind = 'meaning', isPhone = true, scrollTop = 0, isCalm = false } = options;
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  const handlers = {};
  const sheet = makeElement();
  sheet.offsetHeight = SHEET_HEIGHT;
  sheet.scrollTop = scrollTop;
  const scrim = makeElement();
  const state = { closed: 0 };
  const x = { click: () => { state.closed += 1; } };
  const selector = kind === 'popup' ? '.sheet-overlay > .modal-panel' : '.def-popup';
  const inside = { closest: wanted => (wanted === selector ? sheet : null) };
  if (kind === 'popup') {
    sheet.parentElement = scrim;
    sheet.querySelector = wanted => (wanted === '.modal-close' ? x : null);
  }
  const window = {
    matchMedia: () => ({ matches: isPhone }),
    closeDefinition: () => {
      state.closed += 1;
      sheet.isConnected = false;
    },
  };
  const document = {
    addEventListener: (type, handler) => {
      (handlers[type] ||= []).push(handler);
    },
    querySelector: wanted => (kind === 'meaning' && wanted === '.def-overlay' ? scrim : null),
    querySelectorAll: () => [],
    documentElement: { style: { getPropertyValue: () => '' } },
  };
  const fire = (type, event) => (handlers[type] || []).forEach(handler => handler(event));
  // One clock for events, performance.now() and the frames, as in a browser.
  const clock = { now: 0, frames: [] };
  const context = vm.createContext({
    window, document, String, Math, setTimeout,
    ...motionGlobals,
    isMotionReduced: () => isCalm,
    getComputedStyle: () => ({ getPropertyValue: name => (name === '--scrim' ? SCRIM : '') }),
    requestAnimationFrame: callback => clock.frames.push(callback),
    cancelAnimationFrame: id => { clock.frames[id - 1] = null; },
    performance: { now: () => clock.now },
  });
  loadMobileView(context);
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

  const touch = ([px, py]) => ({ clientX: px, clientY: py });

  // A drag from (0, 0) through moves to [dx, dy], evenly spread over `ms`,
  // let go at the last. Returns how many moves stopped the page scrolling.
  function drag(moves, ms = SLOW_MS, target = inside) {
    const startedAt = clock.now;
    fire('touchstart', { touches: [touch([0, 0])], target, timeStamp: startedAt });
    let prevented = 0;
    moves.forEach((move, i) => {
      clock.now = startedAt + (ms * (i + 1)) / moves.length;
      fire('touchmove', {
        touches: [touch(move)], timeStamp: clock.now, preventDefault: () => { prevented += 1; },
      });
    });
    const last = moves[moves.length - 1];
    fire('touchend', { changedTouches: [touch(last)], timeStamp: clock.now, preventDefault: () => {} });
    return prevented;
  }

  // Holds the finger at the last move, without letting go.
  function hold(moves) {
    fire('touchstart', { touches: [touch([0, 0])], target: inside, timeStamp: clock.now });
    for (const move of moves) {
      clock.now += 40;
      fire('touchmove', { touches: [touch(move)], timeStamp: clock.now, preventDefault: () => {} });
    }
  }

  return { window, sheet, scrim, state, drag, hold, runToRest, fire };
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
    const slowStep = slow.runToRest(1)[0];
    const flicked = load();
    flicked.drag([[0, 20], [0, 150]], 120);
    // One frame after letting go, the flicked sheet has gone further.
    assert.ok(flicked.runToRest(1)[0] > slowStep);
  });

  it('springs back from a short drag and is handed back to the CSS', () => {
    const { sheet, scrim, state, drag, runToRest } = load();
    drag([[0, 20], [0, 60]]);
    const offsets = runToRest();
    assert.ok(offsets.length > 1);
    assert.ok(offsets.every(at => at >= 0), 'never lifts off the bottom');
    assert.equal(state.closed, 0);
    assert.equal(sheet.style.transform, undefined);
    assert.equal(scrim.style.opacity, undefined);
    assert.equal(sheet.classList.contains('is-moved'), false);
    // Handed back, its opening slide would start again: skipped to its end.
    assert.ok(sheet.skipped > 0 && scrim.skipped > 0);
  });

  it('closes at once when the finger already pulled it off the bottom', () => {
    const { state, drag } = load();
    drag([[0, 20], [0, SHEET_HEIGHT + 40]]);
    assert.equal(state.closed, 1);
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
    const { fire, sheet, drag } = load();
    drag([[0, 20], [0, 60]]);
    const target = { closest: () => sheet };
    fire('touchstart', { touches: [{ clientX: 0, clientY: 0 }], target, timeStamp: 0 });
    let prevented = 0;
    fire('touchmove', { touches: [{ clientX: 0, clientY: 90 }], timeStamp: 1, preventDefault: () => { prevented += 1; } });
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

// Share and Invite: a panel inside its own dim, closed by its X.
describe('dragging a Share or Invite sheet', () => {
  it('fades only the dim\'s colour, so the sheet itself stays solid', () => {
    const { sheet, scrim, hold } = load({ kind: 'popup' });
    hold([[0, 20], [0, 150]]);
    assert.equal(sheet.style.transform, 'translateY(150px)');
    assert.equal(scrim.style.backgroundColor, `color-mix(in srgb, ${SCRIM} 50%, transparent)`);
    assert.equal(scrim.style.opacity, undefined);
  });

  it('presses its X once it has sprung away, then puts it back for next time', () => {
    const { sheet, scrim, state, drag, runToRest } = load({ kind: 'popup' });
    drag([[0, 20], [0, 150]]);
    runToRest();
    assert.equal(state.closed, 1);
    // Still down while its popup fades out.
    assert.ok(offsetOf(sheet) > SHEET_HEIGHT / 2);
    mock.timers.tick(CLOSE_WAIT_MS);
    assert.equal(sheet.style.transform, undefined);
    assert.equal(scrim.style.backgroundColor, undefined);
    assert.equal(sheet.classList.contains('is-moved'), false);
  });

  it('springs back on a short drag and keeps it open', () => {
    const { sheet, scrim, state, drag, runToRest } = load({ kind: 'popup' });
    drag([[0, 20], [0, 60]]);
    runToRest();
    assert.equal(state.closed, 0);
    assert.equal(sheet.style.transform, undefined);
    assert.equal(scrim.style.backgroundColor, undefined);
    assert.equal(sheet.classList.contains('is-moved'), false);
  });
});

// A tap on a box that brings up the keyboard raises a Share or Invite sheet
// first; a read-only box (Invite's link) brings none, so it is left alone.
describe('a tap on a box in a sheet', () => {
  // Matches the few selectors sheet-drag.js asks a field about.
  function makeField({ isReadOnly }) {
    const overlay = makeElement();
    const panel = { getBoundingClientRect: () => ({ top: 400 }) };
    overlay.querySelector = () => panel;
    const field = {
      readOnly: isReadOnly, focused: 0,
      focus() { this.focused += 1; },
      closest(selector) {
        if (selector === '.sheet-overlay') return overlay;
        const isField = selector.split(',').some(part => /^\s*input\b/.test(part)
          && (!part.includes(':not([readonly])') || !isReadOnly));
        return isField ? field : null;
      },
    };
    return { overlay, field };
  }

  function tapOn(field) {
    const swipe = load({ kind: 'popup' });
    let prevented = 0;
    const at = { clientX: 40, clientY: 500 };
    swipe.fire('touchstart', { touches: [at], target: field, timeStamp: 0 });
    swipe.fire('touchend', { changedTouches: [at], timeStamp: 80, preventDefault: () => { prevented += 1; } });
    return prevented;
  }

  it('raises the sheet, then gives the box the cursor', () => {
    const { overlay, field } = makeField({ isReadOnly: false });
    assert.equal(tapOn(field), 1);
    assert.equal(overlay.classList.contains('is-typing'), true);
    assert.equal(field.focused, 1);
  });

  it('leaves a read-only box to the tap', () => {
    const { overlay, field } = makeField({ isReadOnly: true });
    assert.equal(tapOn(field), 0);
    assert.equal(overlay.classList.contains('is-typing'), false);
  });
});
