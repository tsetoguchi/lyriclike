// A first visit starts quiet: the sidebar, the rhymes and the bar under the
// lyrics (on a phone, the tabs and the bottom bar) come back once the writer
// stops typing.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function fakeBody(classes = []) {
  const set = new Set(classes);
  return {
    set,
    classList: {
      add: (...names) => names.forEach(name => set.add(name)),
      remove: (...names) => names.forEach(name => set.delete(name)),
      contains: name => set.has(name),
    },
  };
}

function runBoot({ wide = true, stored = {} } = {}) {
  const body = fakeBody();
  vm.runInNewContext(read('sidebar-boot.js'), {
    document: { body },
    window: { matchMedia: () => ({ matches: wide }) },
    localStorage: { getItem: key => (key in stored ? stored[key] : null) },
  });
  return body.set;
}

// A button on the fake page: where it sits, and the animations played on it.
// appleBar: the button sits in a pill Apple's own bar stands in for, so the
// page hides its copy.
function fakeEl(id, x, y, { shown = true, appleBar = false } = {}) {
  const el = {
    id,
    played: [],
    visibility: appleBar ? 'hidden' : 'visible',
    getClientRects: () => (shown ? [{}] : []),
    getBoundingClientRect: () => ({ left: x - 10, top: y - 10, width: 20, height: 20 }),
    closest: selector => (appleBar && selector.includes('glass-bar-native') ? {} : null),
    animate(keyframes, timing) {
      const animation = { keyframes: JSON.parse(JSON.stringify(keyframes)), timing: { ...timing }, done: false, finish() { this.done = true; } };
      animation.finished = new Promise(() => {});
      el.played.push(animation);
      return animation;
    },
  };
  return el;
}

const TOKENS = {
  '--duration-fast': 150, '--duration-base': 200, '--duration-bubble': 250, '--stagger-bubble': 150, '--bubble-total-max': 1000,
  '--duration-quiet-pause': motionGlobals.readMotionMs('--duration-quiet-pause'),
};

function runQuiet({ text = '', currentUser, NativeShell, bubbles = [], surfaces = [], reduced = false } = {}) {
  const body = fakeBody(['quiet-start', 'quiet-bar', 'quiet-rail']);
  const listeners = {};
  const lyrics = {
    value: text,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    addEventListener: (type, fn) => { (listeners[type] ||= new Set()).add(fn); },
    removeEventListener: (type, fn) => { listeners[type]?.delete(fn); },
  };
  const fire = (type, event = { isTrusted: true }) => [...(listeners[type] || [])].forEach(fn => fn(event));
  const docListeners = {};
  const window = { currentUser, NativeShell, CSS: { supports: () => true } };
  // A hand-wound clock: only `wait` moves time on. The newest timer is the
  // pause; the bubbles' taps keep their own list.
  let timer = null;
  const taps = [];
  const setTimeout = (fn, ms) => {
    if (fn.name === 'feelPop') { const tap = { fn, ms }; taps.push(tap); return tap; }
    timer = { fn, ms }; return timer;
  };
  const clearTimeout = handle => {
    if (handle === timer) timer = null;
    const at = taps.indexOf(handle);
    if (at >= 0) taps.splice(at, 1);
  };
  const felt = [];
  const AppHaptics = { pop: () => felt.push('pop'), preparePop: () => felt.push('prepare') };
  const sent = [];
  class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } }
  vm.runInNewContext(read('quiet-start.js'), {
    window,
    setTimeout,
    clearTimeout,
    Promise,
    getComputedStyle: el => ({ visibility: el.visibility || 'visible' }),
    readMotionMs: token => TOKENS[token],
    readMotionEase: token => token,
    readMotionToken: () => '0.6',
    isMotionReduced: () => reduced,
    AppHaptics,
    CustomEvent,
    document: {
      dispatchEvent: event => sent.push(event),
      body,
      getElementById: () => lyrics,
      querySelectorAll: selector => (selector.includes('#rhymes-panel') ? surfaces : bubbles),
      addEventListener: (type, fn) => { docListeners[type] = fn; },
      removeEventListener: (type, fn) => { if (docListeners[type] === fn) delete docListeners[type]; },
    },
  });
  const type = value => { lyrics.value = value; fire('input'); };
  // The page itself putting words in (the example opening), not a person.
  const fill = value => { lyrics.value = value; fire('input', { isTrusted: false }); };
  const wait = ms => {
    if (timer && timer.ms <= ms) { const { fn } = timer; timer = null; fn(); }
  };
  const leave = () => fire('blur');
  // Plays every tap due by then, as the clock would.
  const tapUntil = ms => taps.filter(tap => tap.ms <= ms).forEach(tap => { taps.splice(taps.indexOf(tap), 1); tap.fn(); });
  return { classes: body.set, type, fill, wait, leave, body, docListeners, window, taps, tapUntil, felt, sent };
}

describe('quiet first visit: boot', () => {
  it('starts quiet on a wide screen with nothing stored', () => {
    assert.deepEqual([...runBoot()].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  it('on a phone too', () => {
    assert.deepEqual([...runBoot({ wide: false })].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  // The last three outlast a wipe of the others less often, and any of them
  // means someone has signed in or saved here.
  for (const key of ['swag_draft', 'sample_seen', 'first_write_tracked', 'sidebar_open',
    'signed_in_hint', 'first_sign_in_tracked', 'first_save_tracked']) {
    it(`not once ${key} is stored`, () => {
      const set = runBoot({ stored: { [key]: '1' } });
      assert.ok(![...set].some(name => name.startsWith('quiet')));
    });
  }
});

describe('quiet first visit: coming back', () => {
  it('nothing comes back while the words are coming', () => {
    const quiet = runQuiet();
    quiet.type('I');
    quiet.wait(1000);
    quiet.type('I left the porch light on');
    quiet.type('I left the porch light on\nThe way');
    assert.deepEqual([...quiet.classes].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  it('the rhymes and the bar come back together at a pause', () => {
    const quiet = runQuiet();
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    assert.deepEqual([...quiet.classes], ['quiet-rail']);
  });

  it('or when the writer leaves the page', () => {
    const quiet = runQuiet();
    quiet.type('I left the porch light on');
    quiet.leave();
    assert.deepEqual([...quiet.classes], ['quiet-rail']);
  });

  it('a pause or leaving with no words keeps it quiet', () => {
    const quiet = runQuiet();
    quiet.type('  \n');
    quiet.wait(1500);
    quiet.leave();
    assert.deepEqual([...quiet.classes].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  it('the rail comes back when the sidebar opens', () => {
    const quiet = runQuiet();
    quiet.body.set.add('sidebar-open');
    quiet.docListeners['sidebar-change']();
    assert.ok(!quiet.classes.has('quiet-rail'));
  });

  it('a signed-in writer gets everything', () => {
    assert.equal(runQuiet({ currentUser: { id: 'u' } }).classes.size, 0);
    const later = runQuiet();
    later.window.currentUser = { id: 'u' };
    later.docListeners['auth-checked']();
    assert.equal(later.classes.size, 0);
  });

  // iOS can clear the webview's storage, and with it every first-visit
  // mark, while the app's saved sign-in survives. That person is back,
  // not new, and the launch logo is still up when the phone answers.
  it('a sign-in saved in the app ends it, even with the marks wiped', async () => {
    const quiet = runQuiet({ NativeShell: { hasSavedSession: Promise.resolve(true) } });
    await Promise.resolve();
    assert.equal(quiet.classes.size, 0);
  });

  it('the app with no saved sign-in stays quiet', async () => {
    const quiet = runQuiet({ NativeShell: { hasSavedSession: Promise.resolve(false) } });
    await Promise.resolve();
    assert.deepEqual([...quiet.classes].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  it('the example fills five lines, so it all shows', () => {
    assert.deepEqual([...runQuiet({ text: 'a\nb\nc\nd\ne' }).classes], ['quiet-rail']);
  });

  // The tour starts the moment the example opens and looks for the switches
  // and the rhymes. Waiting for a pause would hide them from it.
  it('opening the example later shows it all at once, with no pause', () => {
    const quiet = runQuiet();
    quiet.fill('a\nb\nc\nd\ne');
    assert.deepEqual([...quiet.classes], ['quiet-rail']);
  });

  it('the page wiping itself keeps it quiet', () => {
    const quiet = runQuiet();
    quiet.fill('');
    assert.deepEqual([...quiet.classes].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });
});

// A phone's bottom row: the chip over the middle of the bar, the three
// switches on the left, the two places on the right.
function phoneRow() {
  return [
    fakeEl('syllable-toggle', 40, 800),
    fakeEl('rhyme-scheme-toggle', 90, 800),
    fakeEl('internal-rhyme-toggle', 140, 800),
    fakeEl('notebook-btn', 300, 800),
    fakeEl('create-btn', 350, 800),
    fakeEl('rhymes-chip', 195, 740),
  ];
}

const startOf = el => el.played.find(a => a.keyframes.transform)?.timing.delay;

describe('quiet first visit: the buttons pop in', () => {
  it('as bubbles from 0.6 on the spring, fading in over the fast step', () => {
    const bubbles = phoneRow();
    const quiet = runQuiet({ bubbles });
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    for (const el of bubbles) {
      const [pop, fade] = el.played;
      assert.deepEqual(pop.keyframes, { transform: ['scale(0.6)', 'none'] });
      assert.equal(pop.timing.duration, 250);
      assert.equal(pop.timing.easing, '--ease-bubble');
      assert.deepEqual(fade.keyframes, { opacity: [0, 1] });
      assert.equal(fade.timing.duration, 150);
      assert.equal(fade.timing.delay, pop.timing.delay);
    }
  });

  it('chip first, then outward along the bar, one at a time, 150ms apart', () => {
    const bubbles = phoneRow();
    const quiet = runQuiet({ bubbles });
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    const at = Object.fromEntries(bubbles.map(el => [el.id, startOf(el)]));
    // Rhyme Scheme and Notebook, then Syllables and Create, are as far from
    // the chip as each other: left goes first.
    assert.deepEqual(at, {
      'rhymes-chip': 0,
      'internal-rhyme-toggle': 150,
      'rhyme-scheme-toggle': 300,
      'notebook-btn': 450,
      'syllable-toggle': 600,
      'create-btn': 750,
    });
    assert.equal(Math.max(...Object.values(at)) + 250, 1000);
  });

  it('starts under the writing when there is no chip', () => {
    const bubbles = [
      fakeEl('syllable-toggle', 100, 600),
      fakeEl('rhyme-scheme-toggle', 220, 600),
      fakeEl('internal-rhyme-toggle', 330, 600),
      fakeEl('share-btn', 700, 600),
    ];
    const quiet = runQuiet({ bubbles });
    quiet.type('I left the porch light on');
    quiet.leave();
    // The lyrics' centre is 200,200.
    assert.deepEqual(bubbles.map(startOf), [150, 0, 300, 450]);
  });

  it('squeezes the step so the last still lands by the 1000ms cap', () => {
    const bubbles = Array.from({ length: 10 }, (_, i) => fakeEl(`b${i}`, 100 + i * 30, 800));
    const quiet = runQuiet({ bubbles });
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    const starts = bubbles.map(startOf).sort((a, b) => a - b);
    assert.equal(new Set(starts).size, 10);
    assert.equal(Math.round(starts[9] + 250), 1000);
  });

  it('skips a button that is not on screen', () => {
    const hidden = fakeEl('create-btn', 350, 800, { shown: false });
    const quiet = runQuiet({ bubbles: [hidden] });
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    assert.equal(hidden.played.length, 0);
  });

  it('surfaces fade in without growing', () => {
    const panel = fakeEl('rhymes-panel', 900, 400);
    const quiet = runQuiet({ surfaces: [panel] });
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    assert.deepEqual(panel.played.map(a => a.keyframes), [{ opacity: [0, 1] }]);
  });

  it('typing or tapping mid-pop puts them all in place at once', () => {
    for (const how of ['type', 'pointerdown', 'keydown']) {
      const bubbles = phoneRow();
      const quiet = runQuiet({ bubbles });
      quiet.type('I left the porch light on');
      quiet.wait(1500);
      if (how === 'type') quiet.type('I left the porch light on\n');
      else quiet.docListeners[how]();
      assert.ok(bubbles.every(el => el.played.every(a => a.done)), how);
    }
  });

  it('Reduce Motion: one fade for all, together, no growing', () => {
    const bubbles = phoneRow();
    const quiet = runQuiet({ bubbles, reduced: true });
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    for (const el of bubbles) {
      assert.deepEqual(el.played.map(a => a.keyframes), [{ opacity: [0, 1] }]);
      assert.equal(el.played[0].timing.delay, 0);
    }
  });

  it('not for the example or a signed-in writer', () => {
    const example = phoneRow();
    runQuiet({ text: 'a\nb\nc\nd\ne', bubbles: example });
    const openedLater = phoneRow();
    runQuiet({ bubbles: openedLater }).fill('a\nb\nc\nd\ne');
    const signedIn = phoneRow();
    runQuiet({ currentUser: { id: 'u' }, bubbles: signedIn });
    assert.ok([...example, ...openedLater, ...signedIn].every(el => el.played.length === 0));
  });

  it('only once: nothing pops again later', () => {
    const bubbles = phoneRow();
    const quiet = runQuiet({ bubbles });
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    const first = bubbles.map(el => el.played.length);
    quiet.type('I left the porch light on\nagain');
    quiet.wait(1500);
    quiet.leave();
    assert.deepEqual(bubbles.map(el => el.played.length), first);
  });
});

describe('quiet first visit: felt and sent to Apple\'s bar', () => {
  const popAfterPause = (options) => {
    const quiet = runQuiet(options);
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    return quiet;
  };

  it('a tap in the hand as each bubble starts, readied first', () => {
    const quiet = popAfterPause({ bubbles: phoneRow() });
    assert.deepEqual(quiet.taps.map(tap => tap.ms), [0, 150, 300, 450, 600, 750]);
    assert.deepEqual(quiet.felt, ['prepare']);
    quiet.tapUntil(1000);
    assert.deepEqual(quiet.felt, ['prepare', 'pop', 'pop', 'pop', 'pop', 'pop', 'pop']);
  });

  it('tells Apple\'s bar the order, the delays and the pop\'s length', () => {
    const quiet = popAfterPause({ bubbles: phoneRow() });
    const [plan] = quiet.sent;
    assert.equal(plan.type, 'quiet-pop');
    assert.equal(plan.detail.duration, 250);
    assert.deepEqual(JSON.parse(JSON.stringify(plan.detail.steps)), [
      { id: 'rhymes-chip', delay: 0 },
      { id: 'internal-rhyme-toggle', delay: 150 },
      { id: 'rhyme-scheme-toggle', delay: 300 },
      { id: 'notebook-btn', delay: 450 },
      { id: 'syllable-toggle', delay: 600 },
      { id: 'create-btn', delay: 750 },
    ]);
  });

  it('counts the buttons Apple\'s bar draws, though the page hides its copies', () => {
    const bubbles = [
      fakeEl('rhymes-chip', 195, 740),
      fakeEl('syllable-toggle', 40, 800, { appleBar: true }),
      fakeEl('create-btn', 350, 800, { appleBar: true }),
    ];
    const quiet = popAfterPause({ bubbles });
    // Both as far from the chip: left first.
    assert.deepEqual([...quiet.sent[0].detail.steps.map(step => step.id)], ['rhymes-chip', 'syllable-toggle', 'create-btn']);
    assert.equal(quiet.taps.length, 3);
  });

  it('but not a button simply hidden in the page', () => {
    const hidden = fakeEl('create-btn', 350, 800);
    hidden.visibility = 'hidden';
    const quiet = popAfterPause({ bubbles: [hidden] });
    assert.equal(hidden.played.length, 0);
    assert.equal(quiet.taps.length, 0);
  });

  it('typing mid-pop stops the taps still to come and settles Apple\'s bar too', () => {
    const quiet = popAfterPause({ bubbles: phoneRow() });
    quiet.tapUntil(150);
    quiet.type('I left the porch light on\n');
    assert.equal(quiet.taps.length, 0);
    assert.deepEqual(quiet.sent.map(event => event.type), ['quiet-pop', 'quiet-pop-settle']);
  });

  it('Reduce Motion: one tap for all, and no plan', () => {
    const quiet = popAfterPause({ bubbles: phoneRow(), reduced: true });
    assert.deepEqual(quiet.felt, ['prepare', 'pop']);
    assert.equal(quiet.taps.length, 0);
    assert.equal(quiet.sent.length, 0);
  });
});

describe('quiet first visit: page', () => {
  it('hides the rhymes, the bar and the rail shortcuts', () => {
    const css = read('styles.css');
    assert.match(css, /body\.quiet-start \.rhymes-panel,\n  body\.quiet-start \.resize-handle,\n  body\.quiet-start \.rhymes-chip,\n  body\.quiet-bar \.lyric-bar,\n  body\.quiet-rail #sidebar-rail > :not\(#rail-open-btn\) \{\n    display: none;/);
  });

  it('hides the phone tabs and the bottom bar', () => {
    assert.match(read('styles.css'), /body\.quiet-start \.mobile-tabs,\n  body\.quiet-bar \.bottom-nav \{\n    display: none;/);
  });

  it('tucks the phone bar away only when it would cover words', () => {
    assert.match(read('app.js'), /setBottomNavDucked\(scrollTop > 0 && writingReachesBar\)/);
  });

  it('keeps the sidebar folded while quiet', () => {
    assert.match(read('sidebar.js'), /readSidebarPreference\(\) && !isQuiet\)/);
  });

  it('loads quiet-start.js', () => {
    assert.match(read('index.html'), /<script src="quiet-start\.js"><\/script>/);
    assert.match(read('_headers'), /\/quiet-start\.js\n  Cache-Control: no-cache/);
  });
});
