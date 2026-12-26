// On a slow connection the logo used to lift after 3 seconds over an empty
// "Untitled" page, as if the song were gone, and the song landed later. It
// now stays until the song is there, up to 9 seconds.
//
//   node --test test/phone/splash-song.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../splash.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
const never = new Promise(() => {});

// splash.js in a head, on a clock the test moves. The rhymes never arrive,
// so only the song and the clock can lift the logo.
function openPage({ expectsAccount = true, isApp = false, words = '', isSample = false } = {}) {
  const classes = new Set();
  const listeners = {};
  const lyrics = { value: words };
  let now = 0;
  let timers = [];
  const page = {
    document: {
      documentElement: {
        classList: {
          add: (...names) => names.forEach(name => classes.add(name)),
          remove: (...names) => names.forEach(name => classes.delete(name)),
          contains: name => classes.has(name),
        },
      },
      getElementById: id => (id === 'lyrics' ? lyrics : null),
      addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
      dispatchEvent() {},
      fonts: { ready: Promise.resolve() },
    },
    localStorage: { getItem: () => (expectsAccount ? '1' : null), setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    NativeShell: { isNative: isApp },
    performance: { now: () => now },
    setTimeout: (fn, ms) => timers.push({ at: now + ms, fn }),
    requestAnimationFrame: fn => fn(),
    rhymeDataSettled: () => never,
    isSampleShowing: () => isSample,
    readMotionMs: () => 0,
    Event: class {},
  };
  page.window = page;
  vm.runInNewContext(SOURCE, page);
  return {
    page, lyrics,
    isLifted: () => classes.has('is-splash-fading') || !classes.has('is-splashing'),
    async say(type) {
      (listeners[type] || []).splice(0).forEach(fn => fn());
      await settle();
    },
    async waitTo(ms) {
      now = ms;
      const due = timers.filter(timer => timer.at <= now);
      timers = timers.filter(timer => timer.at > now);
      due.forEach(timer => timer.fn());
      await settle();
    },
  };
}

async function signIn(visit) {
  visit.page.currentUser = { email: 'writer@example.com' };
  await visit.say('auth-checked');
  await visit.say('DOMContentLoaded');
}

describe('the logo over a song still on its way', () => {
  it('stays past 3 seconds, and lifts once the song is there', async () => {
    const visit = openPage();
    await signIn(visit);
    await visit.waitTo(3000);
    assert.equal(visit.isLifted(), false);
    await visit.say('notebook-opened');
    assert.equal(visit.isLifted(), true);
  });

  it('stays while the sign-in check itself is slow', async () => {
    const visit = openPage();
    await visit.say('DOMContentLoaded');
    await visit.waitTo(3000);
    assert.equal(visit.isLifted(), false);
  });

  it('gives up at 9 seconds', async () => {
    const visit = openPage();
    await signIn(visit);
    await visit.waitTo(8999);
    assert.equal(visit.isLifted(), false);
    await visit.waitTo(9000);
    assert.equal(visit.isLifted(), true);
  });

  it('does not wait past 3 seconds for the rhymes', async () => {
    const visit = openPage();
    await signIn(visit);
    await visit.say('notebook-opened');
    assert.equal(visit.isLifted(), false);
    await visit.waitTo(3000);
    assert.equal(visit.isLifted(), true);
  });

  it('lifts at 3 seconds when the words are on the page already', async () => {
    const visit = openPage({ words: 'Kept on this phone' });
    await signIn(visit);
    await visit.waitTo(3000);
    assert.equal(visit.isLifted(), true);
  });

  it('does not take the example for the song', async () => {
    const visit = openPage({ words: 'The example verse', isSample: true });
    await signIn(visit);
    await visit.waitTo(3000);
    assert.equal(visit.isLifted(), false);
  });

  it('lifts as soon as the server says nobody is signed in', async () => {
    const visit = openPage();
    await visit.say('DOMContentLoaded');
    await visit.waitTo(3000);
    visit.page.currentUser = null;
    await visit.say('auth-checked');
    assert.equal(visit.isLifted(), true);
  });

  it('still gives a signed-out app launch 3 seconds', async () => {
    const visit = openPage({ expectsAccount: false, isApp: true });
    await visit.say('DOMContentLoaded');
    await visit.waitTo(3000);
    assert.equal(visit.isLifted(), true);
  });
});
