// page-menu.js: holding a sidebar page opens its menu, and the same finger
// can slide onto an item and let go to pick it. Letting go anywhere else
// leaves the menu open, and a scroll before the hold opens nothing.
//
//   node --test test/editor/page-menu-slide.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it, mock } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';

const SOURCE = readFileSync(new URL('../../page-menu.js', import.meta.url), 'utf8');
const HOLD_MS = motionGlobals.readMotionMs('--duration-hold');

function makeElement(extra = {}) {
  const handlers = {};
  const names = new Set();
  return {
    handlers,
    dataset: {},
    hidden: false,
    style: {},
    classList: {
      add: name => names.add(name),
      remove: name => names.delete(name),
      contains: name => names.has(name),
    },
    addEventListener: (type, handler) => { handlers[type] = handler; },
    setAttribute() {},
    getBoundingClientRect: () => ({ top: 0, bottom: 40, left: 0 }),
    offsetHeight: 100,
    ...extra,
  };
}

function setUp() {
  mock.timers.enable({ apis: ['setTimeout'] });
  const renameItem = makeElement();
  renameItem.dataset.action = 'rename';
  renameItem.closest = () => renameItem;
  const overlay = makeElement({
    querySelectorAll: () => [],
    contains: node => node === renameItem,
  });
  const elements = {
    'page-menu-overlay': overlay,
    'page-menu': makeElement(),
    'page-menu-share': makeElement(),
    'page-menu-remove': makeElement(),
  };
  const state = { pointAt: null };
  const felt = [];
  const window = {
    AppHaptics: new Proxy({}, { get: (_, moment) => () => felt.push(moment) }),
  };
  const document = {
    getElementById: id => elements[id] || null,
    elementFromPoint: () => state.pointAt,
    addEventListener() {},
    removeEventListener() {},
  };
  vm.runInNewContext(SOURCE, {
    window, document, setTimeout, clearTimeout, Math, Object, Number, String,
    innerHeight: 800,
    // The hold stays real; every slide is instant.
    readMotionMs: token => (token === '--duration-hold' ? motionGlobals.readMotionMs(token) : 0),
    readMotionNumber: motionGlobals.readMotionNumber,
  });
  const ran = [];
  const row = makeElement();
  window.PageMenu.watchForHold(row, () => window.PageMenu.open(row, 'Song', {
    share: null,
    rename: () => ran.push('rename'),
    remove: () => ran.push('remove'),
    removeLabel: 'Delete',
  }));
  return { row, overlay, renameItem, state, ran, felt };
}

function touch(x, y) {
  return { pointerType: 'touch', clientX: x, clientY: y, cancelable: true, preventDefault() { this.prevented = true; } };
}

describe('page menu hold and slide', () => {
  it('picks the item the finger lets go on, and shuts the menu', () => {
    const { row, overlay, renameItem, state, ran, felt } = setUp();
    row.handlers.pointerdown(touch(10, 10));
    mock.timers.tick(HOLD_MS);
    assert.equal(overlay.classList.contains('open'), true);
    state.pointAt = renameItem;
    row.handlers.pointermove(touch(10, 60));
    assert.equal(renameItem.classList.contains('is-picking'), true);
    row.handlers.pointerup(touch(10, 60));
    assert.deepEqual(ran, ['rename']);
    assert.equal(overlay.classList.contains('open'), false);
    assert.equal(renameItem.classList.contains('is-picking'), false);
    // The snap is readied at the finger's touch, so it plays without delay.
    assert.deepEqual(felt, ['startTicks', 'prepareSnap', 'snap', 'tick', 'endTicks']);
    mock.timers.reset();
  });

  it('leaves the menu open when the finger lets go off the items', () => {
    const { row, overlay, ran } = setUp();
    row.handlers.pointerdown(touch(10, 10));
    mock.timers.tick(HOLD_MS);
    row.handlers.pointermove(touch(200, 300));
    row.handlers.pointerup(touch(200, 300));
    assert.deepEqual(ran, []);
    assert.equal(overlay.classList.contains('open'), true);
    mock.timers.reset();
  });

  it('keeps the list from scrolling only while sliding', () => {
    const { row } = setUp();
    const before = touch(10, 10);
    row.handlers.touchmove(before);
    assert.equal(before.prevented, undefined);
    row.handlers.pointerdown(touch(10, 10));
    mock.timers.tick(HOLD_MS);
    const during = touch(10, 30);
    row.handlers.touchmove(during);
    assert.equal(during.prevented, true);
    row.handlers.pointerup(touch(10, 30));
    const after = touch(10, 30);
    row.handlers.touchmove(after);
    assert.equal(after.prevented, undefined);
    mock.timers.reset();
  });

  it('opens nothing when the finger moves off to scroll first', () => {
    const { row, overlay } = setUp();
    row.handlers.pointerdown(touch(10, 10));
    row.handlers.pointermove(touch(10, 40));
    mock.timers.tick(HOLD_MS);
    assert.equal(overlay.classList.contains('open'), false);
    mock.timers.reset();
  });
});
