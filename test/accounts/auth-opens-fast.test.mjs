// A tap on Log in used to wait for the server to say what to offer, so on a
// slow phone nothing happened. The question now goes out as soon as the page
// knows nobody is signed in, and a tap waits only a moment for a late answer.
//
//   node --test test/accounts/auth-opens-fast.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../auth-forms.js', import.meta.url), 'utf8');
const ANSWER = { password: true, apple: true, appleWeb: false };
const settle = () => new Promise(resolve => setImmediate(resolve));

function fakeElement() {
  const classes = new Set();
  return {
    hidden: true, textContent: '', value: '', dataset: {}, offsetParent: null,
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
    },
    addEventListener() {}, setAttribute() {}, removeAttribute() {}, appendChild() {}, focus() {},
    contains: () => false, querySelectorAll: () => [],
    fades: [],
    animate(frames, timing) { this.fades.push({ from: frames[0].opacity, ...timing }); },
  };
}

// The modal on a phone's web page. `requests` holds each question still
// unanswered; runTimers lets every wait run out.
function loadModal({ currentUser, isMotionReduced = false } = {}) {
  const elements = new Map();
  const listeners = {};
  const requests = [];
  const timers = [];
  const glides = [];
  const byId = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const page = {
    currentUser,
    document: {
      getElementById: byId, querySelector: () => fakeElement(), querySelectorAll: () => [],
      createElement: fakeElement, head: fakeElement(),
      addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    },
    fetch: () => new Promise((resolve, reject) => requests.push({
      answer: body => resolve({ ok: true, json: async () => body }),
      fail: () => reject(new TypeError('Failed to fetch')),
    })),
    setTimeout: fn => timers.push(fn),
    clearTimeout() {},
    isMobileView: () => true,
    readMotionMs: token => (token === '--duration-fast' ? 150 : 0),
    readMotionEase: token => token,
    isMotionReduced: () => isMotionReduced,
    NativeShell: { platform: 'web', isNative: false },
    startSignIn() {}, startAppleSignIn() {}, showUser() {},
    SheetDrag: { slideTop: (panel, change) => { glides.push(panel); change(); } },
    trackEvent() {}, addEventListener() {},
  };
  page.window = page;
  vm.runInNewContext(SOURCE, page);
  return {
    page, requests, glides,
    isOpen: () => byId('auth-overlay').classList.contains('open'),
    isShown: id => !byId(id).hidden,
    fades: id => byId(id).fades,
    checkSignIn(user) {
      page.currentUser = user;
      (listeners['auth-checked'] || []).forEach(fn => fn());
    },
    runTimers: () => timers.splice(0).forEach(fn => fn()),
  };
}

describe('opening Log in', () => {
  it('asks what to offer once nobody is signed in, before any tap', () => {
    const modal = loadModal();
    assert.equal(modal.requests.length, 0);
    modal.checkSignIn(null);
    assert.equal(modal.requests.length, 1);
  });

  it('asks right away when the sign-in check answered first', () => {
    assert.equal(loadModal({ currentUser: null }).requests.length, 1);
  });

  it('asks nothing for someone who is signed in', () => {
    const modal = loadModal();
    modal.checkSignIn({ email: 'writer@example.com' });
    assert.equal(modal.requests.length, 0);
  });

  it('opens when the answer is late, and fills in the email box once it comes', async () => {
    const modal = loadModal({ currentUser: null });
    modal.page.openAuthModal();
    await settle();
    assert.equal(modal.isOpen(), false, 'it gives the answer a moment first');
    modal.runTimers();
    await settle();
    assert.equal(modal.isOpen(), true);
    assert.equal(modal.isShown('auth-form'), false);
    modal.requests[0].answer(ANSWER);
    await settle();
    assert.equal(modal.isShown('auth-form'), true);
  });

  async function openLate(options) {
    const modal = loadModal({ currentUser: null, ...options });
    modal.page.openAuthModal();
    modal.runTimers();
    await settle();
    modal.requests[0].answer(ANSWER);
    await settle();
    return modal;
  }

  it('fades in what came late, over the shared step', async () => {
    const modal = await openLate();
    for (const id of ['auth-form', 'auth-divider']) {
      assert.deepEqual(modal.fades(id).map(fade => ({ ...fade })),
        [{ from: 0, duration: 150, easing: '--ease-standard' }]);
    }
    assert.equal(modal.fades('auth-google').length, 0, 'it was there already');
  });

  it('glides the panel to its new height', async () => {
    const modal = await openLate();
    assert.equal(modal.glides.length, 1);
    // Added to the slide the panel may still be opening with.
    const drag = readFileSync(new URL('../../sheet-drag.js', import.meta.url), 'utf8');
    assert.match(drag.slice(drag.indexOf('function slideTop')), /composite: 'add'/);
  });

  it('shows it at once with Reduce Motion on', async () => {
    const modal = await openLate({ isMotionReduced: true });
    assert.equal(modal.isShown('auth-form'), true);
    assert.equal(modal.fades('auth-form').length, 0);
  });

  it('leaves a closed panel closed when the late answer comes', async () => {
    const modal = loadModal({ currentUser: null });
    modal.page.openAuthModal();
    modal.runTimers();
    await settle();
    modal.page.closeAuthModal();
    modal.requests[0].answer(ANSWER);
    await settle();
    assert.equal(modal.isOpen(), false);
    assert.equal(modal.isShown('auth-form'), false);
  });

  it('waits for the answer when an emailed link needs the password box', async () => {
    const modal = loadModal({ currentUser: null });
    modal.page.openAuthModal({ view: 'reset' });
    modal.runTimers();
    await settle();
    assert.equal(modal.isOpen(), false);
    modal.requests[0].answer(ANSWER);
    await settle();
    assert.equal(modal.isOpen(), true);
  });

  it('asks again on the next tap when the first question failed', async () => {
    const modal = loadModal({ currentUser: null });
    modal.requests[0].fail();
    await settle();
    modal.page.openAuthModal();
    assert.equal(modal.requests.length, 2);
    modal.requests[1].answer(ANSWER);
    await settle();
    assert.equal(modal.isShown('auth-form'), true);
  });
});
