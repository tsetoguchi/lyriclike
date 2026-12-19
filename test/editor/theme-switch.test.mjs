// theme-switch.js: a tap on Light mode grows the new theme out of the
// switch's knob as a circle over a picture of the old one, on the reveal
// tokens. Reduce Motion fades it in; a browser without view transitions
// changes at once. Apple's parts change when the reveal ends, and only the
// last of two quick taps settles them.
//
//   node --test test/editor/theme-switch.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../theme-switch.js', import.meta.url), 'utf8');
const REVEAL_CLASS = 'is-theme-revealing';
const TOKENS = {
  '--duration-theme-reveal': 280,
  '--duration-theme-fade': 200,
  '--ease-theme-reveal': 'cubic-bezier(0, 0, 0.2, 1)',
};
// A 390 x 844 phone, the knob's middle at (340, 300).
const VIEW = { width: 390, height: 844 };
const KNOB = { left: 322, top: 290, width: 36, height: 20 };

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

function load({ viewTransitions = true, reduced = false, hidden = false } = {}) {
  const log = [];
  const classes = new Set();
  const animations = [];
  const transitions = [];
  let theme = 'dark';
  const handlers = {};
  const button = {
    setAttribute() {},
    addEventListener: (type, handler) => { handlers[type] = handler; },
    querySelector: () => ({ getBoundingClientRect: () => KNOB }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }),
  };
  const root = {
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
    },
    animate: (frames, options) => animations.push(JSON.parse(JSON.stringify({ frames, options }))),
  };
  const document = {
    hidden,
    documentElement: root,
    getElementById: () => button,
  };
  if (viewTransitions) {
    document.startViewTransition = update => {
      const ready = deferred();
      const finished = deferred();
      const transition = { ready: ready.promise, finished: finished.promise, update, ready_: ready, finished_: finished };
      transitions.push(transition);
      return transition;
    };
  }
  const window = {
    AppTheme: {
      current: () => theme,
      set: next => { theme = next; log.push(`set ${next}`); },
      setPage: next => { theme = next; log.push(`page ${next}`); },
      settleNative: () => log.push(`native ${theme}`),
    },
    AppHaptics: { tap: () => log.push('haptic tap'), prepareTap: () => log.push('haptic ready') },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  vm.runInNewContext(SOURCE, {
    window,
    document,
    innerWidth: VIEW.width,
    innerHeight: VIEW.height,
    Math,
    readMotionMs: token => TOKENS[token],
    readMotionEase: token => TOKENS[token],
    isMotionReduced: () => reduced,
  });
  return { tap: () => handlers.click(), touch: () => handlers.pointerdown(), log, classes, animations, transitions };
}

// Lets the ready and finished handlers run.
const settle = () => new Promise(resolve => setImmediate(resolve));
const themeOnly = log => log.filter(entry => !entry.startsWith('haptic'));

describe('theme-switch reveal', () => {
  it('changes at once in a browser without view transitions', () => {
    const { tap, log, classes } = load({ viewTransitions: false });
    tap();
    assert.deepEqual(themeOnly(log), ['set light']);
    assert.equal(classes.has(REVEAL_CLASS), false);
  });

  it('changes at once while the page is hidden', () => {
    const { tap, log, transitions } = load({ hidden: true });
    tap();
    assert.deepEqual(themeOnly(log), ['set light']);
    assert.equal(transitions.length, 0);
  });

  it('turns the page inside the transition and holds Apple\'s parts', () => {
    const { tap, log, classes, transitions } = load();
    tap();
    assert.equal(classes.has(REVEAL_CLASS), true);
    assert.deepEqual(themeOnly(log), []);
    transitions[0].update();
    assert.deepEqual(themeOnly(log), ['page light']);
  });

  it('grows a circle from the knob to the farthest corner on the reveal tokens', async () => {
    const { tap, animations, transitions } = load();
    tap();
    transitions[0].ready_.resolve();
    await settle();
    assert.equal(animations.length, 1);
    const { frames, options } = animations[0];
    // The knob's middle is (340, 300); the far corner is (0, 844).
    const radius = Math.hypot(340, 544);
    assert.deepEqual(frames, [
      { clipPath: 'circle(0px at 340px 300px)' },
      { clipPath: `circle(${radius}px at 340px 300px)` },
    ]);
    assert.deepEqual(options, {
      duration: 280,
      easing: TOKENS['--ease-theme-reveal'],
      pseudoElement: '::view-transition-new(root)',
    });
  });

  it('fades the new theme in under Reduce Motion', async () => {
    const { tap, animations, transitions } = load({ reduced: true });
    tap();
    transitions[0].ready_.resolve();
    await settle();
    assert.deepEqual(animations[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
    assert.equal(animations[0].options.duration, 200);
  });

  it('settles Apple\'s parts and drops the class when the reveal ends', async () => {
    const { tap, log, classes, transitions } = load();
    tap();
    transitions[0].update();
    transitions[0].finished_.resolve();
    await settle();
    assert.deepEqual(themeOnly(log), ['page light', 'native light']);
    assert.equal(classes.has(REVEAL_CLASS), false);
  });

  it('still settles when the browser skips the reveal', async () => {
    const { tap, log, classes, animations, transitions } = load();
    tap();
    transitions[0].update();
    transitions[0].ready_.reject(new Error('skipped'));
    transitions[0].finished_.resolve();
    await settle();
    assert.equal(animations.length, 0);
    assert.deepEqual(themeOnly(log), ['page light', 'native light']);
    assert.equal(classes.has(REVEAL_CLASS), false);
  });

  it('lets only the last of two quick taps settle', async () => {
    const { tap, log, classes, transitions } = load();
    tap();
    transitions[0].update();
    tap();
    transitions[1].update();
    transitions[0].finished_.resolve();
    await settle();
    assert.equal(classes.has(REVEAL_CLASS), true, 'the second reveal is still running');
    assert.deepEqual(themeOnly(log), ['page light', 'page dark']);
    transitions[1].finished_.resolve();
    await settle();
    assert.deepEqual(themeOnly(log), ['page light', 'page dark', 'native dark']);
    assert.equal(classes.has(REVEAL_CLASS), false);
  });

  // haptics.js: a switch flipping plays one light tap, as iOS's own
  // switches do (the 12-13 haptics audit passed it). The reveal is the
  // switch's picture, not a second moment: it lands silent, like a fold.
  it('plays the switch\'s one light tap, readied on touch, and lands silent', async () => {
    const { tap, touch, log, transitions } = load();
    touch();
    tap();
    assert.deepEqual(log, ['haptic ready', 'haptic tap']);
    transitions[0].update();
    transitions[0].ready_.resolve();
    transitions[0].finished_.resolve();
    await settle();
    assert.equal(log.filter(entry => entry.startsWith('haptic')).length, 2);
  });

  it('plays the same tap where the reveal can\'t run', () => {
    const { tap, log } = load({ viewTransitions: false });
    tap();
    assert.deepEqual(log, ['set light', 'haptic tap']);
  });
});
