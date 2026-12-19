// A Notebook fold fades its pages: in one after another from the top as it
// unfolds, out from the bottom up as it folds (cascadeFade() in motion.js).
// The whole wave takes the fold length, so it lands with the chevron.
//
//   node --test "test/editor/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals, readMotionMs, readMotionNumber } from '../support/motion.mjs';

const readMotionEase = motionGlobals.readMotionEase;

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
      assert.equal(row.fades[0].timing.duration, OPEN_MS - 2 * STEP_MS);
      assert.deepEqual(Array.from(row.fades[0].frames, frame => frame.opacity), [0, 1]);
    }
  });

  it('fades out from the bottom up over the close length', () => {
    const rows = ['a', 'b', 'c'].map(fakeRow);
    cascadeFade({ rows, isOpening: false, done() {} });
    assert.deepEqual(rows.map(row => row.fades[0].timing.delay), [2 * STEP_MS, STEP_MS, 0]);
    for (const row of rows) {
      assert.equal(row.fades[0].timing.duration, CLOSE_MS - 2 * STEP_MS);
      assert.deepEqual(Array.from(row.fades[0].frames, frame => frame.opacity), [1, 0]);
    }
  });

  it('spaces a long list evenly across half the fold length, so no rows bunch up', () => {
    const rows = Array.from({ length: 61 }, (_, index) => fakeRow(String(index)));
    cascadeFade({ rows, isOpening: true, done() {} });
    const delays = rows.map(row => row.fades[0].timing.delay);
    assert.equal(delays.at(-1), OPEN_MS / 2);
    const gaps = delays.slice(1).map((delay, index) => delay - delays[index]);
    for (const gap of gaps) assert.ok(Math.abs(gap - OPEN_MS / 2 / 60) < 1e-9, `gap ${gap}ms`);
  });

  // The chevron turns over the fold length, so the last row lands with it.
  for (const [isOpening, length] of [[true, OPEN_MS], [false, CLOSE_MS]]) {
    for (const count of [1, 2, 5, 12, 60]) {
      it(`fits the whole wave in the fold length (${isOpening ? 'open' : 'fold'}, ${count} rows)`, () => {
        const rows = Array.from({ length: count }, (_, index) => fakeRow(String(index)));
        cascadeFade({ rows, isOpening, done() {} });
        const end = Math.max(...rows.map(row => row.fades[0].timing.delay + row.fades[0].timing.duration));
        assert.ok(Math.abs(end - length) < 1e-9 || end < length, `ends at ${end}ms`);
      });
    }
  }

  it('drifts each row from the heading side on the fold curve', () => {
    const [row] = [fakeRow('a')];
    cascadeFade({ rows: [row], isOpening: true, done() {} });
    const { frames, timing } = row.fades[0];
    assert.equal(frames[0].transform, `translateY(${-readMotionNumber('--list-fold-drift')}px)`);
    assert.equal(frames[1].transform, 'none');
    assert.equal(timing.easing, readMotionEase('--ease-fold'));
  });

  // What sits below the pages glides over the whole fold length instead of
  // jumping when the layout changes, drawn solid while it moves.
  for (const [isOpening, length, frames] of [
    [false, CLOSE_MS, ['none', 'translateY(-90px)']],
    [true, OPEN_MS, ['translateY(-90px)', 'none']],
  ]) {
    it(`glides what sits below by its distance (${isOpening ? 'open' : 'fold'})`, () => {
      const below = { ...fakeRow('heading'), ...fakeElement('heading') };
      below.fades = [];
      const stop = cascadeFade({ rows: [fakeRow('a')], glide: [{ el: below, distance: 90 }], isOpening, done() {} });
      const [glide] = below.fades;
      assert.deepEqual(Array.from(glide.frames, frame => frame.transform), frames);
      assert.equal(glide.timing.duration, length);
      assert.equal(glide.timing.easing, readMotionEase('--ease-fold'));
      assert.equal(below.classList.contains('is-gliding'), true);
      stop();
      assert.equal(below.classList.contains('is-gliding'), false);
    });
  }

  // The open page's wash is drawn as a shadow while it glides. If its
  // background could fade when the glide ends, the wash would drop out and
  // fade back in: the title would blink.
  it('drops the glide look with no fade, then gives the row its fades back', () => {
    const below = { ...fakeRow('open page'), ...fakeElement('open page') };
    below.fades = [];
    const seen = [];
    const remove = below.classList.remove;
    below.classList.remove = (...cs) => { seen.push(`remove with transition ${below.style.transition}`); remove(...cs); };
    Object.defineProperty(below, 'offsetWidth', { get() { seen.push(`flush with transition ${below.style.transition}`); return 0; } });
    const stop = cascadeFade({ rows: [fakeRow('a')], glide: [{ el: below, distance: 90 }], isOpening: false, done() {} });
    stop();
    assert.deepEqual(seen, ['remove with transition none', 'flush with transition none']);
    assert.equal(below.style.transition, '');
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
  // A group heading below the pages: 120px down with them laid out, 12px
  // with them folded.
  const heading = fakeElement('heading');
  Object.defineProperty(heading, 'offsetTop', { get: () => (list.classList.contains('is-own-folded') ? 12 : 120) });
  list.children = [...rows, heading];
  const fades = [];
  const stored = {};
  const window = {
    document,
    localStorage: { getItem: key => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; } },
    escapeHtml: text => text,
    currentUser: null,
    ...motionGlobals,
    cascadeFade({ rows: faded, glide, isOpening, done }) {
      fades.push({
        names: Array.from(faded, row => row.name),
        glide: Array.from(glide, ({ el, distance }) => [el.name, distance]),
        isOpening,
        isFoldedWhileFading: list.classList.contains('is-own-folded'),
        done,
      });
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

  // The heading below moves by the gap between the open and folded layouts.
  it('glides the heading below by the height the pages leave, both ways', () => {
    const page = loadNotebook();
    page.clickFold();
    assert.deepEqual(page.fades[0].glide, [['heading', 108]]);
    page.fades[0].done();
    page.clickFold();
    assert.deepEqual(page.fades[1].glide, [['heading', 108]]);
  });
});
