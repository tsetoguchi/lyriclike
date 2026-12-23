// A sign-in that ran out while the writer was away hides their notebook. The
// page says so, with a way back in, only on a device that was signed in.
//
//   node --test "test/accounts/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { loadMobileView } from '../support/mobile-view.mjs';

const SOURCE = readFileSync(new URL('../../auth.js', import.meta.url), 'utf8');
const SIGNED_IN = { email: 'ann@example.com', page_limit: null };
const settle = () => new Promise(resolve => setImmediate(resolve));

function fakeElement() {
  return {
    style: {}, textContent: '', parentElement: null, dataset: {},
    classList: { add() {}, remove() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, setAttribute() {},
  };
}

// Loads auth.js on a device that was, or was not, signed in last time.
async function loadAuth({ wasSignedIn, fetch, readyState = 'complete' }) {
  const seen = { notices: [], events: [], opened: [], remembered: wasSignedIn };
  const listeners = {};
  const document = {
    readyState,
    getElementById: () => fakeElement(),
    addEventListener(type, listener) { listeners[type] = listener; },
    dispatchEvent() {},
    body: fakeElement(),
    documentElement: fakeElement(),
    visibilityState: 'visible',
  };
  const context = {
    document,
    fetch,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    Event: class {},
    NotebookList: { load() {}, refreshPageCount() {} },
    PageNotice: { show: (text, actions) => seen.notices.push({ text, actions }), hide() {} },
    setSignedInProperty() {},
    trackEvent: (name) => seen.events.push(name),
    trackEventOnce() {},
    openNotebook() {},
    wasSignedIn: () => seen.remembered,
    rememberSignedIn: (isSignedIn) => { seen.remembered = isSignedIn; },
  };
  context.window = context;
  loadMobileView(context);
  vm.runInNewContext(SOURCE, context);
  await settle();
  context.openSignIn = (entry) => seen.opened.push(entry);
  return { seen, listeners };
}

const signedOut = async () => ({ ok: false, status: 401, json: async () => ({}) });
const signedIn = async () => ({ ok: true, status: 200, json: async () => SIGNED_IN });
const serverError = async () => ({ ok: false, status: 500, json: async () => ({}) });
const offline = async () => { throw new Error('offline'); };

describe('the notice after a sign-in runs out', () => {
  it('tells a returning writer and offers Log in', async () => {
    const { seen } = await loadAuth({ wasSignedIn: true, fetch: signedOut });

    assert.equal(seen.notices.length, 1);
    assert.match(seen.notices[0].text, /You were logged out/);
    assert.equal(seen.notices[0].actions[0].label, 'Log in');
    seen.notices[0].actions[0].onClick();
    assert.deepEqual(seen.opened, ['logged_out_notice']);
    assert.deepEqual(seen.events, ['logged_out_notice_shown']);
  });

  it('waits for the page to finish loading, which can clear a notice', async () => {
    const { seen, listeners } = await loadAuth({
      wasSignedIn: true, fetch: signedOut, readyState: 'loading',
    });

    assert.equal(seen.notices.length, 0);
    listeners.DOMContentLoaded();
    assert.equal(seen.notices.length, 1);
  });

  it('says nothing to a visitor who was not signed in here', async () => {
    const { seen } = await loadAuth({ wasSignedIn: false, fetch: signedOut });
    assert.equal(seen.notices.length, 0);
  });

  it('says nothing while signed in, offline, or when the server fails', async () => {
    for (const fetch of [signedIn, offline, serverError]) {
      const { seen } = await loadAuth({ wasSignedIn: true, fetch });
      assert.equal(seen.notices.length, 0);
    }
  });
});
