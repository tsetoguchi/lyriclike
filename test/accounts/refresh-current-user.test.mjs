// auth.js's refreshCurrentUser asks /api/me again after something on the
// server changed the account (a purchase in the iOS app), and redraws only
// the page count. It keeps the same user object, and a failure or a
// different account by then changes nothing.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { loadMobileView } from '../support/mobile-view.mjs';

const SOURCE = readFileSync(new URL('../../auth.js', import.meta.url), 'utf8');
const EMAIL = 'ann@example.com';

// Every element the file touches at load, with nothing behind it.
function fakeElement() {
  return {
    style: {}, textContent: '', parentElement: null,
    classList: { add() {}, remove() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, setAttribute() {},
  };
}

// Waits out the sign-in check auth.js runs as it loads.
async function loadAuth(answers) {
  const calls = { pageCount: 0, fetches: 0, events: [] };
  const listeners = {};
  const context = {
    document: {
      getElementById: () => fakeElement(),
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatchEvent(event) { calls.events.push(event.type); },
      body: fakeElement(),
      documentElement: fakeElement(),
      visibilityState: 'visible',
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: async () => { calls.fetches += 1; return answers.shift(); },
    Event: class { constructor(type) { this.type = type; } },
    // The test clock, when a test mocks one.
    Date: globalThis.Date,
    NotebookList: { load() {}, refreshPageCount: () => { calls.pageCount += 1; } },
    setSignedInProperty() {},
    trackEventOnce() {},
  };
  context.window = context;
  loadMobileView(context);
  vm.runInNewContext(SOURCE, context);
  await new Promise(resolve => setImmediate(resolve));
  const fire = async (type) => {
    for (const fn of listeners[type] || []) fn();
    await new Promise(resolve => setImmediate(resolve));
  };
  return { context, calls, fire };
}

function answer(body, ok = true) {
  return { ok, status: ok ? 200 : 401, json: async () => body };
}

const NOT_SIGNED_IN = answer(null, false);
const NO_LIMIT_NOW = answer({ email: EMAIL, page_limit: null });
const OTHER_ACCOUNT = answer({ email: 'bo@example.com', page_limit: null });

describe('refreshCurrentUser', () => {
  it('takes the new limits into the same user and redraws the page count', async () => {
    const { context, calls } = await loadAuth([NOT_SIGNED_IN, NO_LIMIT_NOW]);
    const user = { email: EMAIL, page_limit: 5 };
    context.currentUser = user;
    await context.refreshCurrentUser();
    assert.equal(context.currentUser, user);
    assert.equal(user.page_limit, null);
    assert.equal(calls.pageCount, 1);
  });

  it('tells extensions the account was refreshed', async () => {
    const { context, calls } = await loadAuth([NOT_SIGNED_IN, NO_LIMIT_NOW]);
    context.currentUser = { email: EMAIL, page_limit: 5 };
    await context.refreshCurrentUser();
    assert.equal(calls.events.at(-1), 'account-refreshed');
  });

  it('changes nothing when the server answers an error', async () => {
    const { context, calls } = await loadAuth([NOT_SIGNED_IN, answer(null, false)]);
    const user = { email: EMAIL, page_limit: 5 };
    context.currentUser = user;
    await context.refreshCurrentUser();
    assert.equal(user.page_limit, 5);
    assert.equal(calls.pageCount, 0);
  });

  it('changes nothing when the answer is another account', async () => {
    const { context } = await loadAuth([NOT_SIGNED_IN, OTHER_ACCOUNT]);
    const user = { email: EMAIL, page_limit: 5 };
    context.currentUser = user;
    await context.refreshCurrentUser();
    assert.equal(user.page_limit, 5);
  });

  it('does nothing while signed out', async () => {
    const { context, calls } = await loadAuth([NOT_SIGNED_IN]);
    context.currentUser = null;
    await context.refreshCurrentUser();
    assert.equal(calls.pageCount, 0);
  });
});

describe('coming back to the page', () => {
  const SIGNED_IN = answer({ email: EMAIL, page_limit: 5 });

  it('asks again after a minute away, so a reward shows without a reload', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 0 });
    const { context, calls, fire } = await loadAuth([SIGNED_IN, NO_LIMIT_NOW]);
    context.currentUser = { email: EMAIL, page_limit: 5 };
    t.mock.timers.tick(60 * 1000);
    await fire('visibilitychange');
    assert.equal(calls.fetches, 2);
    assert.equal(context.currentUser.page_limit, null);
  });

  it('does not ask again after a quick look away', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: 0 });
    const { context, calls, fire } = await loadAuth([SIGNED_IN]);
    context.currentUser = { email: EMAIL, page_limit: 5 };
    t.mock.timers.tick(59 * 1000);
    await fire('visibilitychange');
    assert.equal(calls.fetches, 1);
  });
});
