// The server logs a visit once per person per UTC day when the page asks
// /api/me who is signed in (functions/api/me.js). The page asks as it loads,
// but the iPhone app, or a tab left open, can sit in the background across
// days. auth.js asks again when the page comes back on a new UTC day, so that
// return is counted too. It also asks after a minute away, so a change made
// elsewhere shows; a quicker look away asks nothing.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { loadMobileView } from '../support/mobile-view.mjs';

const SOURCE = readFileSync(new URL('../../auth.js', import.meta.url), 'utf8');
const DAY_MS = 24 * 60 * 60 * 1000;
// Noon UTC, so an hour either way stays on the same UTC day.
const QUICK_MS = 30 * 1000;
const START = Date.UTC(2026, 11, 14, 12);
const SIGNED_IN = { email: 'ann@example.com', page_limit: null };

function fakeElement() {
  return {
    style: {}, textContent: '', parentElement: null,
    classList: { add() {}, remove() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, setAttribute() {},
  };
}

function answer(body, ok = true) {
  return { ok, json: async () => body };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

// Loads auth.js with a clock that the test moves, and counts each ask.
async function loadAuth({ firstAnswer = answer(SIGNED_IN) } = {}) {
  const listeners = {};
  const state = { now: START, asks: 0, answers: [firstAnswer], visibilityState: 'visible' };
  const document = {
    getElementById: () => fakeElement(),
    addEventListener(type, listener) {
      (listeners[type] = listeners[type] || []).push(listener);
    },
    dispatchEvent() {},
    body: fakeElement(),
    documentElement: fakeElement(),
    get visibilityState() {
      return state.visibilityState;
    },
  };
  const context = {
    setTimeout() {}, addEventListener() {},
    document,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: async () => {
      state.asks += 1;
      return state.answers.shift() || answer(SIGNED_IN);
    },
    Event: class {},
    NotebookList: { load() {}, refreshPageCount() {} },
    setSignedInProperty() {},
    trackEventOnce() {},
    Date: { now: () => state.now },
    openNotebook() {},
  };
  context.window = context;
  loadMobileView(context);
  vm.runInNewContext(SOURCE, context);
  await settle();

  async function comeBack(laterMs, { failWith } = {}) {
    state.visibilityState = 'hidden';
    for (const listener of listeners.visibilitychange || []) listener();
    state.now += laterMs;
    if (failWith) state.answers.push(failWith);
    state.visibilityState = 'visible';
    for (const listener of listeners.visibilitychange || []) listener();
    await settle();
  }

  async function hide() {
    state.visibilityState = 'hidden';
    for (const listener of listeners.visibilitychange || []) listener();
    await settle();
  }

  return { context, state, comeBack, hide };
}

describe('visit on return', () => {
  it('asks once as the page loads', async () => {
    const { state } = await loadAuth();
    assert.equal(state.asks, 1);
  });

  it('asks nothing more after a quick look away', async () => {
    const { state, comeBack } = await loadAuth();
    await comeBack(QUICK_MS);
    assert.equal(state.asks, 1);
  });

  it('asks again after an hour away the same day', async () => {
    const { state, comeBack } = await loadAuth();
    await comeBack(60 * 60 * 1000);
    assert.equal(state.asks, 2);
  });

  it('asks again when the page comes back on a new UTC day', async () => {
    const { state, comeBack } = await loadAuth();
    await comeBack(DAY_MS);
    assert.equal(state.asks, 2);
  });

  it('asks only once on that new day', async () => {
    const { state, comeBack } = await loadAuth();
    await comeBack(DAY_MS);
    await comeBack(QUICK_MS);
    assert.equal(state.asks, 2);
  });

  it('asks nothing while signed out', async () => {
    const { state, comeBack } = await loadAuth({ firstAnswer: answer(null, false) });
    await comeBack(DAY_MS);
    assert.equal(state.asks, 1);
  });

  it('tries again on the next return when an ask fails', async () => {
    const { state, comeBack } = await loadAuth();
    await comeBack(DAY_MS, { failWith: answer(null, false) });
    await comeBack(60 * 1000);
    assert.equal(state.asks, 3);
  });

  it('asks nothing as the page hides, even on a new day', async () => {
    const { state, hide } = await loadAuth();
    state.now += DAY_MS;
    await hide();
    assert.equal(state.asks, 1);
  });
});
