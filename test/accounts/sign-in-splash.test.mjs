// Coming back from Google or Apple lands on a page that does not know yet
// that anyone signed in. auth.js leaves a note as it sends the writer away,
// and splash.js reads it, so the logo covers the page until it is theirs.
//
//   node --test test/accounts/sign-in-splash.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { loadMobileView } from '../support/mobile-view.mjs';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function makeStorage(isBlocked = false) {
  const items = new Map();
  const guard = () => { if (isBlocked) throw new Error('storage blocked'); };
  return {
    getItem: key => { guard(); return items.has(key) ? items.get(key) : null; },
    setItem: (key, value) => { guard(); items.set(key, String(value)); },
    removeItem: key => { guard(); items.delete(key); },
  };
}

// One page load in this tab: splash.js alone, as in the head. Returns the
// window and the classes it put on <html>.
function openPage({ sessionStorage, localStorage = makeStorage() }) {
  const classes = new Set();
  const classList = {
    add: (...names) => names.forEach(name => classes.add(name)),
    remove: (...names) => names.forEach(name => classes.delete(name)),
    contains: name => classes.has(name),
  };
  const page = {
    document: { documentElement: { classList }, addEventListener() {}, dispatchEvent() {} },
    localStorage, sessionStorage,
    performance: { now: () => 0 },
    setTimeout() {},
    Event: class {},
  };
  page.window = page;
  vm.runInNewContext(read('splash.js'), page);
  return { page, classes };
}

function fakeElement() {
  return {
    style: {}, textContent: '', parentElement: null, dataset: {},
    classList: { add() {}, remove() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, setAttribute() {},
  };
}

// auth.js on that page, signed out.
async function loadAuth(page, { isNative = false } = {}) {
  Object.assign(page.document, {
    readyState: 'complete', body: fakeElement(), visibilityState: 'visible',
    getElementById: () => fakeElement(),
  });
  Object.assign(page, {
    fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    location: { href: '/' },
    NativeShell: { isNative, startGoogleSignIn() {}, startAppleSignIn() {} },
    NotebookList: { load() {} },
    PageNotice: { show() {}, hide() {} },
    setSignedInProperty() {}, trackEvent() {}, trackEventOnce() {},
  });
  loadMobileView(page);
  vm.runInNewContext(read('auth.js'), page);
  await settle();
}

describe('the first page after signing in', () => {
  for (const start of ['startSignIn', 'startAppleSignIn']) {
    it(`opens on the logo after ${start}`, async () => {
      const sessionStorage = makeStorage();
      const { page, classes } = openPage({ sessionStorage });
      assert.equal(classes.has('is-splashing'), false);
      await loadAuth(page);
      page[start]();
      assert.match(page.location.href, /^\/api\/auth\//);

      const back = openPage({ sessionStorage });
      assert.ok(back.classes.has('is-splashing'));
      assert.ok(back.classes.has('expects-account'));
    });
  }

  it('shows the logo only once when the sign-in was given up', async () => {
    const sessionStorage = makeStorage();
    openPage({ sessionStorage }).page.noteSignInStarted();
    openPage({ sessionStorage });
    assert.equal(openPage({ sessionStorage }).classes.has('is-splashing'), false);
  });

  it('does not count a started sign-in as having been signed in', () => {
    const sessionStorage = makeStorage();
    openPage({ sessionStorage }).page.noteSignInStarted();
    assert.equal(openPage({ sessionStorage }).page.wasSignedIn(), false);
  });

  it('leaves no note in the apps, which sign in without leaving the page', async () => {
    const sessionStorage = makeStorage();
    const { page } = openPage({ sessionStorage });
    await loadAuth(page, { isNative: true });
    page.startSignIn();
    assert.equal(openPage({ sessionStorage }).classes.has('is-splashing'), false);
  });

  it('still signs in when storage is blocked', async () => {
    const blocked = makeStorage(true);
    const { page } = openPage({ sessionStorage: blocked, localStorage: blocked });
    await loadAuth(page);
    page.startSignIn();
    assert.match(page.location.href, /google/);
  });
});
