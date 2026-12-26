// The first screen used to drop as it appeared. On the web the words started
// at the top, then moved down as the page's head was measured, and again when
// Log in came in after the sign-in check. In the iPhone app the page also
// dropped once iOS said how tall the clock's strip is. Now the head's room is
// there from the first draw, and the logo waits for the strip.
//
//   node --test test/phone/first-screen-still.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const settle = () => new Promise(resolve => setImmediate(resolve));

function fakeClassList(...names) {
  const classes = new Set(names);
  return {
    add: (...added) => added.forEach(name => classes.add(name)),
    remove: (...gone) => gone.forEach(name => classes.delete(name)),
    contains: name => classes.has(name),
  };
}

const HEAD_WITHOUT_LOG_IN = 51;
const HEAD_WITH_LOG_IN = 111;

function runBoot({ htmlClasses = [], isPhone = true } = {}) {
  const button = { hidden: true, classList: fakeClassList() };
  const styles = {};
  const head = { get offsetHeight() { return button.hidden ? HEAD_WITHOUT_LOG_IN : HEAD_WITH_LOG_IN; } };
  const byId = { 'sign-in-btn-phone': button, 'page-head': head };
  vm.runInNewContext(read('page-head-boot.js'), {
    document: {
      documentElement: { classList: fakeClassList(...htmlClasses) },
      getElementById: id => byId[id],
      querySelector: () => ({ style: { setProperty: (name, value) => { styles[name] = value; } } }),
    },
    isMobileView: () => isPhone,
  });
  return { button, height: styles['--page-head-height'] };
}

describe('a visitor\'s first screen on a phone', () => {
  it('has room for the head and Log in before anything else runs', () => {
    assert.equal(runBoot().height, `${HEAD_WITH_LOG_IN}px`);
  });

  it('keeps Log in unseen until a tap on it can work', () => {
    const { button } = runBoot();
    assert.ok(button.classList.contains('is-early'));
    const auth = read('auth.js');
    const isBound = auth.indexOf("button.addEventListener('click', () => openSignIn(button.dataset.signIn))");
    assert.ok(isBound > 0 && auth.indexOf('\nshowEarlySignIn();') > isBound);
  });

  it('fades Log in, over the step every floating button fades over', () => {
    const css = read('styles.css');
    assert.match(css, /\.page-meta \.sign-in-btn-phone:not\(\[hidden\]\) \{\s*transition: scale var\(--duration-press-now\) var\(--ease-press-now\),\s*opacity var\(--duration-fast\) var\(--ease-standard\);/);
    assert.match(css, /\.page-meta \.sign-in-btn-phone\.is-early:not\(\[hidden\]\) \{\s*opacity: 0;\s*visibility: hidden;/);
    assert.match(css, /html\.glass-buttons-native \.page-meta \.sign-in-btn-phone:not\(\[hidden\]\) \{\s*transition: none;/);
  });

  it('leaves Log in out for someone expected to be signed in', () => {
    const { button } = runBoot({ htmlClasses: ['expects-account'] });
    assert.equal(button.hidden, true);
  });

  it('leaves the words where they are on a computer', () => {
    assert.equal(runBoot({ isPhone: false }).height, undefined);
  });

  it('runs right after the head, before the words are drawn', () => {
    const html = read('index.html');
    const boot = html.indexOf('<script src="page-head-boot.js"></script>');
    assert.ok(boot > html.indexOf('id="page-notice-actions"'));
    assert.ok(boot < html.indexOf('class="lyrics-area"'));
  });
});

// splash.js on a signed-out launch, with a clock and a strip the test moves.
function launch({ platform = 'ios' } = {}) {
  const classes = fakeClassList();
  const listeners = {};
  let now = 0;
  let strip = 0;
  let timers = [];
  let frames = [];
  const page = {
    document: {
      documentElement: { classList: classes },
      getElementById: id => (id === 'app-content' ? { id } : null),
      addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
      dispatchEvent() {},
      fonts: { ready: Promise.resolve() },
    },
    localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null, removeItem() {} },
    NativeShell: { isNative: true, platform },
    performance: { now: () => now },
    setTimeout: (fn, ms) => timers.push({ at: now + ms, fn }),
    requestAnimationFrame: fn => frames.push(fn),
    getComputedStyle: () => ({ paddingTop: `${strip}px` }),
    readMotionMs: () => 0,
    Event: class {},
  };
  page.window = page;
  vm.runInNewContext(read('splash.js'), page);
  const FRAMES = 6;
  async function drawFrames() {
    for (let i = 0; i < FRAMES; i += 1) {
      frames.splice(0).forEach(fn => fn());
      await settle();
    }
  }
  return {
    isLifted: () => classes.contains('is-splash-fading') || !classes.contains('is-splashing'),
    async runScripts() {
      (listeners.DOMContentLoaded || []).forEach(fn => fn());
      await settle();
    },
    async waitTo(ms, { stripHeight = strip } = {}) {
      now = ms;
      strip = stripHeight;
      const due = timers.filter(timer => timer.at <= now);
      timers = timers.filter(timer => timer.at > now);
      due.forEach(timer => timer.fn());
      await settle();
      await drawFrames();
    },
  };
}

describe('the logo in the iPhone app', () => {
  it('waits for the clock\'s strip, so the page is in place when it lifts', async () => {
    const app = launch();
    await app.runScripts();
    await app.waitTo(700);
    assert.equal(app.isLifted(), false);
    await app.waitTo(800, { stripHeight: 62 });
    assert.equal(app.isLifted(), true);
  });

  it('does not wait long where there is no strip', async () => {
    const app = launch();
    await app.runScripts();
    await app.waitTo(1500);
    assert.equal(app.isLifted(), true);
  });

  it('does not wait for it in the Android app', async () => {
    const app = launch({ platform: 'android' });
    await app.runScripts();
    await app.waitTo(700);
    assert.equal(app.isLifted(), true);
  });
});
