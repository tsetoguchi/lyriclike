// A server hiccup or a dropped connection while the page asked who is signed
// in left a signed-in writer looking logged out, with nothing saving, until
// they reloaded. Runs the real functions out of auth.js.
//
//   node --test test/accounts/sign-in-retry.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const AUTH = readFileSync(new URL('../../auth.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function functionSource(name) {
  const start = AUTH.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `auth.js has no ${name}()`);
  return AUTH.slice(start, AUTH.indexOf('\n}\n', start) + 3);
}

const NO_ANSWER = new Error('offline');
const answer = (status, body = {}) => ({ ok: status === 200, status, json: async () => body });

// `answers` is what /api/me says, one per time it is asked.
function loadAuth(answers) {
  const seen = { asked: 0, signIns: 0, remembered: [], waits: [] };
  let timer = null;
  const page = {
    SIGNED_OUT_STATUS: 401, SIGN_IN_RETRY_MS: [2000, 5000], signInTries: 0, signInRetryTimer: null,
    fetch: async () => {
      const next = answers[seen.asked];
      seen.asked += 1;
      if (next === NO_ANSWER) throw next;
      return next;
    },
    noteCounted() {}, whenPageIsUp() {}, showLoggedOutNotice() {},
    showUser: (user) => { page.window.currentUser = user; },
    showSignIn: () => { seen.signIns += 1; page.window.currentUser = null; },
    setTimeout: (fn, ms) => { seen.waits.push(ms); timer = fn; return 1; },
    clearTimeout() {},
    window: { addEventListener() {}, rememberSignedIn: is => seen.remembered.push(is), wasSignedIn: () => true },
  };
  vm.runInNewContext(['initAuth', 'waitForSignInAnswer', 'askWhoIsSignedInAgain'].map(functionSource).join('\n'), page);
  return { page, seen, runTimer: async () => { timer(); for (let i = 0; i < 10; i += 1) await null; } };
}

describe('asking who is signed in', () => {
  for (const [what, first] of [['the server has a problem', answer(503)], ['there is no connection', NO_ANSWER]]) {
    it(`asks again when ${what}`, async () => {
      const { page, seen, runTimer } = loadAuth([first, answer(200, { id: 'u' })]);
      await page.initAuth();
      assert.equal(page.window.currentUser, null);
      assert.deepEqual(seen.remembered, []);
      await runTimer();
      assert.deepEqual(page.window.currentUser, { id: 'u' });
    });
  }

  it('waits longer each time, and draws the signed-out page once', async () => {
    const { page, seen, runTimer } = loadAuth([answer(500), answer(500), answer(500), answer(500)]);
    await page.initAuth();
    await runTimer();
    await runTimer();
    assert.deepEqual(seen.waits, [2000, 5000, 5000]);
    assert.equal(seen.signIns, 1);
  });

  it('takes a real "signed out" as the answer', async () => {
    const { page, seen } = loadAuth([answer(401)]);
    await page.initAuth();
    assert.deepEqual(seen.waits, []);
    assert.deepEqual(seen.remembered, [false]);
  });

  it('does not ask again once someone signed in by hand', async () => {
    const { page, seen, runTimer } = loadAuth([answer(500), answer(200, { id: 'other' })]);
    await page.initAuth();
    page.window.currentUser = { id: 'u' };
    await runTimer();
    assert.equal(seen.asked, 1);
  });
});
