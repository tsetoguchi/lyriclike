// theme-switch.js: a tap on Light mode fades the new theme in over a
// picture of the old one, on the fade tokens, Reduce Motion included; a
// browser without view transitions changes at once. Apple's parts change
// when the fade ends, and only the last of two quick taps settles them.
//
//   node --test test/editor/theme-switch.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../theme-switch.js', import.meta.url), 'utf8');
const FADE_CLASS = 'is-theme-fading';
const TOKENS = {
  '--duration-theme-fade': 450,
  '--ease-theme-fade': 'cubic-bezier(0.4, 0, 0.2, 1)',
};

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
  const attributes = {};
  const button = {
    attributes,
    setAttribute: (name, value) => { attributes[name] = value; },
    getAttribute: name => (name in attributes ? attributes[name] : null),
    addEventListener: (type, handler) => { handlers[type] = handler; },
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
    readMotionMs: token => TOKENS[token],
    readMotionEase: token => TOKENS[token],
    isMotionReduced: () => reduced,
  });
  return { tap: () => handlers.click(), touch: () => handlers.pointerdown(), log, classes, animations, transitions, button };
}

// Lets the ready and finished handlers run.
const settle = () => new Promise(resolve => setImmediate(resolve));
const themeOnly = log => log.filter(entry => !entry.startsWith('haptic'));

describe('theme-switch fade', () => {
  it('changes at once in a browser without view transitions', () => {
    const { tap, log, classes } = load({ viewTransitions: false });
    tap();
    assert.deepEqual(themeOnly(log), ['set light']);
    assert.equal(classes.has(FADE_CLASS), false);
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
    assert.equal(classes.has(FADE_CLASS), true);
    assert.deepEqual(themeOnly(log), []);
    transitions[0].update();
    assert.deepEqual(themeOnly(log), ['page light']);
  });

  it('fades the new theme in over the old one on the fade tokens', async () => {
    const { tap, animations, transitions } = load();
    tap();
    transitions[0].ready_.resolve();
    await settle();
    assert.equal(animations.length, 1);
    assert.deepEqual(animations[0], {
      frames: [{ opacity: 0 }, { opacity: 1 }],
      options: {
        duration: 450,
        easing: TOKENS['--ease-theme-fade'],
        pseudoElement: '::view-transition-new(root)',
      },
    });
  });

  // A fade moves nothing on screen, so Reduce Motion keeps it.
  it('plays the same fade under Reduce Motion', async () => {
    const { tap, animations, transitions } = load({ reduced: true });
    tap();
    transitions[0].ready_.resolve();
    await settle();
    assert.deepEqual(animations[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
    assert.equal(animations[0].options.duration, 450);
  });

  it('settles Apple\'s parts and drops the class when the fade ends', async () => {
    const { tap, log, classes, transitions } = load();
    tap();
    transitions[0].update();
    transitions[0].finished_.resolve();
    await settle();
    assert.deepEqual(themeOnly(log), ['page light', 'native light']);
    assert.equal(classes.has(FADE_CLASS), false);
  });

  it('still settles when the browser skips the fade', async () => {
    const { tap, log, classes, animations, transitions } = load();
    tap();
    transitions[0].update();
    transitions[0].ready_.reject(new Error('skipped'));
    transitions[0].finished_.resolve();
    await settle();
    assert.equal(animations.length, 0);
    assert.deepEqual(themeOnly(log), ['page light', 'native light']);
    assert.equal(classes.has(FADE_CLASS), false);
  });

  it('lets only the last of two quick taps settle', async () => {
    const { tap, log, classes, transitions } = load();
    tap();
    transitions[0].update();
    tap();
    transitions[1].update();
    transitions[0].finished_.resolve();
    await settle();
    assert.equal(classes.has(FADE_CLASS), true, 'the second fade is still running');
    assert.deepEqual(themeOnly(log), ['page light', 'page dark']);
    transitions[1].finished_.resolve();
    await settle();
    assert.deepEqual(themeOnly(log), ['page light', 'page dark', 'native dark']);
    assert.equal(classes.has(FADE_CLASS), false);
  });

  // haptics.js: a switch flipping plays one light tap, as iOS's own
  // switches do (the 12-13 haptics audit passed it). The fade is the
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

  it('plays the same tap where the fade can\'t run', () => {
    const { tap, log } = load({ viewTransitions: false });
    tap();
    assert.deepEqual(log, ['set light', 'haptic tap']);
  });
});

// Two elements with one view-transition-name make the browser skip the
// whole fade and change at once (#725 named every .account-menu-switch,
// and Song reminders has one too).
describe('the switch\'s own fade layer', () => {
  const CSS = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');
  const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

  it('names only the Light mode switch', () => {
    const named = [...CSS.matchAll(/([^{}]+)\{[^}]*view-transition-name:\s*theme-switch/g)].map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim());
    assert.deepEqual(named, [':root.is-theme-fading #theme-toggle-btn .account-menu-switch']);
  });

  it('has one Light mode switch on the page', () => {
    assert.equal(HTML.match(/id="theme-toggle-btn"/g).length, 1);
    const button = HTML.slice(HTML.indexOf('id="theme-toggle-btn"'));
    const inside = button.slice(0, button.indexOf('</button>'));
    assert.equal(inside.match(/class="account-menu-switch"/g).length, 1);
  });
});

// The fade saves the new theme later, inside the view transition, so the
// switch has to show the theme the tap chose, not read the saved one back.
describe('the switch\'s on look', () => {
  it('shows the chosen theme at once, before the fade saves it', () => {
    const { tap, button, transitions, log } = load();
    assert.equal(button.attributes['aria-checked'], 'false');
    tap();
    assert.equal(transitions.length, 1);
    assert.equal(button.attributes['aria-checked'], 'true');
    tap();
    assert.equal(button.attributes['aria-checked'], 'false', 'a second tap mid-fade turns it back');
    assert.equal(transitions.length, 2);
    transitions[1].update();
    assert.ok(log.includes('page dark'), 'the second fade sets dark');
  });

  it('shows the chosen theme with no view transitions too', () => {
    const { tap, button } = load({ viewTransitions: false });
    tap();
    assert.equal(button.attributes['aria-checked'], 'true');
    tap();
    assert.equal(button.attributes['aria-checked'], 'false');
  });
});
