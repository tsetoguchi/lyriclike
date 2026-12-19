// A Notebook fold fades its pages: in one after another from the top as it
// unfolds, out from the bottom up as it folds (cascadeFade() in motion.js).
// The wave never spreads past one fold length, so a long list never drags.
//
//   node --test "test/editor/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals, readMotionMs } from '../support/motion.mjs';

const MOTION_SOURCE = readFileSync(new URL('../../motion.js', import.meta.url), 'utf8');
const LIST_SOURCE = readFileSync(new URL('../../notebook-list.js', import.meta.url), 'utf8');
const OPEN_MS = readMotionMs('--duration-list-fold-open');
const CLOSE_MS = readMotionMs('--duration-list-fold-close');
const STEP_MS = readMotionMs('--stagger-list-fold');

// motion.js's cascadeFade, with rows that record how they were asked to fade.
function loadCascadeFade() {
  const context = {
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    document: { documentElement: {} },
  };
  vm.createContext(context);
  vm.runInContext(MOTION_SOURCE, context);
  Object.assign(context, motionGlobals);
  return context.cascadeFade;
}

function fakeRow(name) {
  return {
    name,
    fades: [],
    animate(frames, timing) {
      const fade = { frames, timing, finished: new Promise(() => {}), cancel() {} };
      this.fades.push(fade);
      return fade;
    },
  };
}

describe('cascadeFade', () => {
  const cascadeFade = loadCascadeFade();

  it('fades in from the top, one stagger step apart, over the open length', () => {
    const rows = ['a', 'b', 'c'].map(fakeRow);
    cascadeFade({ rows, isOpening: true, done() {} });
    assert.deepEqual(rows.map(row => row.fades[0].timing.delay), [0, STEP_MS, 2 * STEP_MS]);
    for (const row of rows) {
      assert.equal(row.fades[0].timing.duration, OPEN_MS);
      assert.deepEqual(Array.from(row.fades[0].frames, frame => frame.opacity), [0, 1]);
    }
  });

  it('fades out from the bottom up over the close length', () => {
    const rows = ['a', 'b', 'c'].map(fakeRow);
    cascadeFade({ rows, isOpening: false, done() {} });
    assert.deepEqual(rows.map(row => row.fades[0].timing.delay), [2 * STEP_MS, STEP_MS, 0]);
    for (const row of rows) {
      assert.equal(row.fades[0].timing.duration, CLOSE_MS);
      assert.deepEqual(Array.from(row.fades[0].frames, frame => frame.opacity), [1, 0]);
    }
  });

  it('never spreads the wave past one fold length', () => {
    const rows = Array.from({ length: 60 }, (_, index) => fakeRow(String(index)));
    cascadeFade({ rows, isOpening: true, done() {} });
    assert.equal(Math.max(...rows.map(row => row.fades[0].timing.delay)), OPEN_MS);
  });

  it('runs done once when stopped', () => {
    let calls = 0;
    const stop = cascadeFade({ rows: [fakeRow('a')], isOpening: true, done: () => calls++ });
    stop();
    stop();
    assert.equal(calls, 1);
  });
});

function fakeElement(name = '') {
  const classes = new Set();
  const listeners = {};
  return {
    name,
    style: {},
    dataset: {},
    listeners,
    classList: {
      toggle(c, force = !classes.has(c)) { if (force) classes.add(c); else classes.delete(c); },
      add(...cs) { for (const c of cs) classes.add(c); },
      remove(...cs) { for (const c of cs) classes.delete(c); },
      contains: c => classes.has(c),
    },
    addEventListener(type, listener) { (listeners[type] ||= []).push(listener); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    setAttribute() {},
  };
}

// The notebook, with its pages a, b and c, none open.
function loadNotebook() {
  const els = {};
  const document = fakeElement();
  document.readyState = 'interactive';
  document.getElementById = id => (els[id] ||= fakeElement());
  const list = document.getElementById('lyrics-list-items');
  const rows = ['a', 'b', 'c'].map(name => fakeElement(name));
  list.querySelectorAll = () => rows;
  const fades = [];
  const stored = {};
  const window = {
    document,
    localStorage: { getItem: key => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; } },
    escapeHtml: text => text,
    currentUser: null,
    ...motionGlobals,
    cascadeFade({ rows: faded, isOpening, done }) {
      fades.push({ names: Array.from(faded, row => row.name), isOpening, isFoldedWhileFading: list.classList.contains('is-own-folded'), done });
      return () => done();
    },
  };
  window.window = window;
  vm.createContext(window);
  vm.runInContext(LIST_SOURCE, window);
  const clickFold = () => {
    const toggle = { dataset: { group: 'own' } };
    for (const listener of els.sidebar.listeners.click) listener({ target: { closest: () => toggle } });
  };
  return { list, fades, clickFold };
}

describe('Notebook fold', () => {
  it('folding fades the pages out, keeping them laid out until the fade is done', () => {
    const page = loadNotebook();
    page.clickFold();
    const [fade] = page.fades;
    assert.deepEqual(fade.names, ['a', 'b', 'c']);
    assert.equal(fade.isOpening, false);
    assert.equal(fade.isFoldedWhileFading, false);
    fade.done();
    assert.equal(page.list.classList.contains('is-own-folded'), true);
  });

  it('unfolding lays the pages out first, then fades them in', () => {
    const page = loadNotebook();
    page.clickFold();
    page.fades[0].done();
    page.clickFold();
    const fade = page.fades[1];
    assert.equal(fade.isOpening, true);
    assert.equal(fade.isFoldedWhileFading, false);
  });
});
