// Hiding the phone's rhymes button: a flick down puts it away with an Undo,
// the account page's switch does the same, and signed in the choice is kept.
// Runs the real rhymes-button.js on a small fake page.
//
//   node --test test/phone/rhymes-button.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';

const SOURCE = readFileSync(new URL('../../rhymes-button.js', import.meta.url), 'utf8');
const KEY = 'rhymes_button_hidden';
const HIDDEN = 'rhymes-button-hidden';

function makeTarget(id) {
  const listeners = [];
  const attributes = new Map();
  const classes = new Set();
  return {
    id,
    style: {},
    hidden: true,
    played: [],
    focused: [],
    focus(options) { this.focused.push(options); },
    classList: {
      contains: name => classes.has(name),
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
    },
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: name => attributes.delete(name),
    getAttribute: name => attributes.get(name) ?? null,
    addEventListener: (type, run, capture = false) => listeners.push({ type, run, capture }),
    // Ends on the next tick, unless cancelled first.
    animate(frames, timing) {
      this.played.push(frames);
      this.timing = timing;
      let cancel = null;
      const finished = new Promise((resolve, reject) => {
        cancel = () => reject(new Error('cancelled'));
        setImmediate(resolve);
      });
      finished.catch(() => {});
      return { finished, cancel };
    },
    // Whether the event got through to whatever else listens for it.
    fire(type, event = {}) {
      let isStopped = false;
      const full = { timeStamp: 0, stopImmediatePropagation: () => { isStopped = true; }, ...event };
      for (const listener of listeners.filter(one => one.type === type)) listener.run(full);
      return !isStopped;
    },
  };
}

const settle = () => new Promise(resolve => { setImmediate(() => setImmediate(resolve)); });

function loadPage({ user = { id: 'ann' }, saved = null, isPhone = true, isReduced = false, isPeeking = false, isPanelOpen = true } = {}) {
  const ids = ['rhymes-chip', 'rhymes-button-note', 'rhymes-button-undo', 'rhymes-button-toggle-btn'];
  const byId = Object.fromEntries(ids.map(id => [id, makeTarget(id)]));
  byId['rhymes-chip'].setAttribute('data-native-glass', '');
  const store = new Map(saved ? [[KEY, saved]] : []);
  const html = makeTarget('html');
  const timers = [];
  const tracked = [];
  const window = Object.assign(makeTarget('window'), motionGlobals, {
    isMotionReduced: () => isReduced,
    isMobileView: () => isPhone,
    currentUser: user,
    localStorage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: key => store.delete(key),
    },
    setTimeout: run => timers.push(run),
    clearTimeout: () => { timers.length = 0; },
    AppHaptics: { tap() {}, prepareTap() {} },
    trackEvent: (name, params) => tracked.push([name, params.via]),
  });
  const document = Object.assign(makeTarget('document'), {
    documentElement: html,
    getElementById: id => byId[id] ?? null,
    querySelector: () => (isPeeking ? null : {}),
  });
  window.document = document;
  window.RhymesPanel = {
    isOpen: () => isPanelOpen,
    open: () => { isPanelOpen = true; document.fire('rhymes-panel-toggled'); },
    close: () => { isPanelOpen = false; document.fire('rhymes-panel-toggled'); },
  };
  vm.runInNewContext(SOURCE, { window, document });
  const chip = byId['rhymes-chip'];
  const finger = (x, y) => ({ pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, timeStamp: 100 });
  return {
    window, document, chip, store, tracked, timers,
    note: byId['rhymes-button-note'], undo: byId['rhymes-button-undo'], toggle: byId['rhymes-button-toggle-btn'],
    isHidden: () => html.classList.contains(HIDDEN),
    async drag(across, down, end = 'pointerup') {
      chip.fire('pointerdown', finger(0, 0));
      for (const part of [0.5, 1]) window.fire('pointermove', finger(across * part, down * part));
      window.fire(end, finger(across, down));
      await settle();
    },
  };
}

describe('a flick down on the rhymes button', () => {
  it('hides it, offers Undo and keeps the choice', async () => {
    const page = loadPage();
    await page.drag(3, 60);
    assert.equal(page.isHidden(), true);
    assert.equal(page.note.hidden, false);
    assert.equal(page.store.get(KEY), '1');
    assert.equal(page.toggle.getAttribute('aria-checked'), 'false');
    assert.equal(page.chip.getAttribute('data-native-glass'), null, 'Apple stops drawing it');
    assert.deepEqual(page.tracked, [['rhymes_button_hide', 'flick']]);
  });

  it('comes back with Undo', async () => {
    const page = loadPage();
    await page.drag(0, 60);
    page.undo.fire('click');
    assert.equal(page.isHidden(), false);
    await settle();
    assert.equal(page.note.hidden, true);
    assert.equal(page.store.has(KEY), false);
    assert.equal(page.chip.getAttribute('data-native-glass'), '');
  });

  it('puts the note away by itself, and the button stays hidden', async () => {
    const page = loadPage();
    await page.drag(0, 60);
    page.timers.at(-1)();
    await settle();
    assert.equal(page.note.hidden, true);
    assert.equal(page.isHidden(), true);
  });

  it('fades the note out over the step the glass buttons fade over', async () => {
    const page = loadPage();
    await page.drag(0, 60);
    page.timers.at(-1)();
    assert.equal(page.note.hidden, false, 'still there while it fades');
    assert.equal(page.note.inert, true, 'and out of reach');
    assert.equal(page.note.played.at(-1).at(-1).opacity, 0);
    assert.equal(page.note.timing.duration, motionGlobals.readMotionMs('--duration-fast'));
    await settle();
    assert.equal(page.note.hidden, true);
    assert.equal(page.note.inert, false);
  });

  it('keeps the note when it is asked for again mid-fade', async () => {
    const page = loadPage();
    await page.drag(0, 60);
    page.timers.at(-1)();
    page.chip.fire('native-glass-flick');
    await settle();
    assert.equal(page.note.hidden, false);
    assert.equal(page.note.inert, false);
  });

  it('takes the note away at once with Reduce Motion on', async () => {
    const page = loadPage({ isReduced: true });
    await page.drag(0, 60);
    page.timers.at(-1)();
    assert.equal(page.note.hidden, true);
    assert.equal(page.note.played.length, 0);
  });

  it('springs back when let go early or taken by the system, and is no tap', async () => {
    for (const [down, end] of [[30, 'pointerup'], [80, 'pointercancel']]) {
      const page = loadPage();
      await page.drag(0, down, end);
      assert.equal(page.isHidden(), false);
      assert.equal(page.chip.style.transform, '');
      assert.equal(page.chip.fire('click', { timeStamp: 120 }), false);
      assert.equal(page.chip.fire('click', { timeStamp: 5000 }), true, 'a later tap still opens the rhymes');
    }
  });

  it('leaves a tap, a sideways swipe, an upward one and a peek alone', async () => {
    for (const [across, down, options] of [[2, 3], [-80, 20], [0, -80], [0, 80, { isPeeking: true }], [0, 80, { isPhone: false }]]) {
      const page = loadPage(options);
      await page.drag(across, down);
      assert.equal(page.isHidden(), false, `${across}, ${down}`);
      assert.equal(page.chip.played.length, 0);
      assert.equal(page.chip.fire('click', { timeStamp: 120 }), true);
    }
  });

  it('ignores a second finger on it mid-flick, so it is never left halfway', async () => {
    const page = loadPage();
    const at = (pointerId, y) => ({ pointerId, pointerType: 'touch', clientX: 0, clientY: y, timeStamp: 100 });
    page.chip.fire('pointerdown', at(1, 0));
    page.window.fire('pointermove', at(1, 30));
    assert.equal(page.chip.fire('pointerdown', at(2, 0)), false, 'nor does it start the hold that peeks');
    page.window.fire('pointerup', at(2, 0));
    page.window.fire('pointerup', at(1, 30));
    assert.equal(page.chip.style.transform, '');
    assert.equal(page.isHidden(), false);
  });

  it('hides at once with Reduce Motion on', async () => {
    const page = loadPage({ isReduced: true });
    await page.drag(0, 60);
    assert.equal(page.isHidden(), true);
    assert.equal(page.chip.played.length, 0);
  });

  it('takes the flick Apple played in the iOS app', () => {
    const page = loadPage();
    page.chip.fire('native-glass-flick');
    assert.equal(page.isHidden(), true);
    assert.equal(page.note.hidden, false);
  });
});

describe('the Rhymes button switch', () => {
  it('hides and shows it, with no note', () => {
    const page = loadPage();
    page.toggle.fire('click');
    assert.equal(page.isHidden(), true);
    assert.equal(page.note.hidden, true);
    page.toggle.fire('click');
    assert.equal(page.isHidden(), false);
    assert.equal(page.store.has(KEY), false);
  });
});

describe('on a computer', () => {
  it('says so each time the panel closes with the button off', async () => {
    const page = loadPage({ isPhone: false, saved: '1' });
    assert.equal(page.note.hidden, true, 'nothing to say while the panel is open');
    for (let round = 0; round < 2; round += 1) {
      page.window.RhymesPanel.close();
      assert.equal(page.note.hidden, false);
      page.window.RhymesPanel.open();
      await settle();
      assert.equal(page.note.hidden, true);
    }
    assert.equal(page.isHidden(), true, 'the switch stays off');
  });

  it('turns the button back on with Undo, and leaves the panel closed', async () => {
    const page = loadPage({ isPhone: false, saved: '1' });
    page.window.RhymesPanel.close();
    page.undo.fire('click', { detail: 1 });
    assert.equal(page.isHidden(), false);
    assert.equal(page.store.has(KEY), false, 'and it is kept');
    assert.equal(page.toggle.getAttribute('aria-checked'), 'true');
    assert.equal(page.window.RhymesPanel.isOpen(), false);
    assert.deepEqual(page.tracked, [['rhymes_button_show', 'undo']]);
    await settle();
    assert.equal(page.note.hidden, true);
  });

  it('moves the keyboard from Undo to the button, with a ring only for a key press', () => {
    for (const [detail, focusVisible] of [[0, undefined], [1, false]]) {
      const page = loadPage({ isPhone: false, saved: '1' });
      page.window.RhymesPanel.close();
      page.undo.fire('click', { detail });
      assert.equal(page.chip.focused.length, 1);
      assert.equal(page.chip.focused[0].preventScroll, true);
      assert.equal(page.chip.focused[0].focusVisible, focusVisible);
    }
  });

  it('says nothing with the button on, or once the panel is back', async () => {
    const page = loadPage({ isPhone: false });
    page.window.RhymesPanel.close();
    assert.equal(page.note.hidden, true);
    page.toggle.fire('click');
    assert.equal(page.note.hidden, false, 'switched off with the panel already closed');
    page.window.RhymesPanel.open();
    await settle();
    assert.equal(page.note.hidden, true);
  });
});

describe('the kept choice', () => {
  it('is still hidden on the next load', () => {
    const page = loadPage({ saved: '1', user: undefined });
    assert.equal(page.isHidden(), true);
    page.window.currentUser = { id: 'ann' };
    page.document.fire('auth-checked');
    assert.equal(page.isHidden(), true);
  });

  it('is dropped once signed out, where no switch could bring it back', () => {
    const page = loadPage({ saved: '1', user: undefined });
    page.window.currentUser = null;
    page.document.fire('auth-checked');
    assert.equal(page.isHidden(), false);
    assert.equal(page.store.has(KEY), false);
  });

  it('stays hidden when the answer is signed out just after the flick', async () => {
    const page = loadPage({ user: undefined });
    await page.drag(0, 60);
    page.window.currentUser = null;
    page.document.fire('auth-checked');
    assert.equal(page.isHidden(), true);
    assert.equal(page.note.hidden, false);
    assert.equal(page.store.has(KEY), false);
  });

  it('is kept once a person who hid it signed out signs in', async () => {
    const page = loadPage({ user: null });
    await page.drag(0, 60);
    page.window.currentUser = { id: 'ann' };
    page.document.fire('auth-checked');
    assert.equal(page.store.get(KEY), '1');
  });

  it('is not kept from a flick while signed out, and stays hidden until the next load', async () => {
    const page = loadPage({ user: null });
    await page.drag(0, 60);
    page.document.fire('auth-checked');
    assert.equal(page.isHidden(), true);
    assert.equal(page.store.has(KEY), false);
  });
});
