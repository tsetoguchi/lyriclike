// Closing the rhymes panel on desktop: the X in its corner closes it, Esc
// inside the panel closes it, and the choice is kept across reloads. While
// it is closed, a chip over the lyrics names the word the panel holds and
// how many perfect rhymes it has; clicking the chip is the way back.
// Clicking a word in the lyrics does not reopen it. Runs the real
// rhymes-close.js against a small fake page, and checks that styles.css only
// acts on the closed state at desktop widths, so phones never change.
//
//   node --test test/editor/rhymes-close.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';
import { loadMobileView } from '../support/mobile-view.mjs';

const STORAGE_KEY = 'rhymes_panel_open';
const CLOSED_CLASS = 'rhymes-closed';
const OPENING_CLASS = 'rhymes-opening';
const WORD_SHOWN_EVENT = 'rhymes-word-shown';
const DESKTOP_MEDIA = '@media (min-width: 769px)';

function readFile(name) {
  return readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

class FakeElement {
  constructor(id, parent = null) {
    this.id = id;
    this.parent = parent;
    this.listeners = {};
    this.focused = false;
    this.textContent = '';
    this.attributes = {};
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, force) => {
        const on = force === undefined ? !classes.has(name) : force;
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
    };
  }

  addEventListener(type, listener) {
    (this.listeners[type] ||= []).push(listener);
  }

  dispatch(type, event = {}) {
    for (const listener of this.listeners[type] || []) listener({ target: this, ...event });
  }

  contains(other) {
    for (let node = other; node; node = node.parent) if (node === this) return true;
    return false;
  }

  focus(options) {
    this.focused = true;
    this.focusOptions = options;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
}

function loadPage({ stored = null, storageThrows = false, phone = false, motion = false } = {}) {
  const main = new FakeElement('main');
  const panel = new FakeElement('rhymes-panel', main);
  const closeBtn = new FakeElement('rhymes-close-btn', panel);
  const sort = new FakeElement('rhyme-sort', panel);
  const sortOption = new FakeElement('sort-option', sort);
  const sortMenu = new FakeElement('rhyme-sort-menu', sort);
  sortMenu.hidden = true;
  sort.querySelector = () => (sortMenu.hidden ? null : sortMenu);
  const results = new FakeElement('rhyme-results', panel);
  const groupHeader = new FakeElement('rhyme-group-header', results);
  const lookup = new FakeElement('rhyme-lookup', panel);
  lookup.blur = () => { document.activeElement = null; };
  const lyrics = new FakeElement('lyrics', main);
  const chip = new FakeElement('rhymes-chip', main);
  const chipWord = new FakeElement('rhymes-chip-word', chip);
  const chipNote = new FakeElement('rhymes-chip-note', chip);
  const byId = {
    'rhymes-panel': panel,
    'rhymes-close-btn': closeBtn,
    'rhyme-sort': sort,
    'rhyme-results': results,
    'rhyme-lookup': lookup,
    'rhymes-chip': chip,
    'rhymes-chip-word': chipWord,
    'rhymes-chip-note': chipNote,
    lyrics,
  };
  const saved = new Map(stored === null ? [] : [[STORAGE_KEY, stored]]);
  const tracked = [];
  const document = new FakeElement('document');
  document.getElementById = (id) => byId[id] || null;
  document.dispatchEvent = (event) => document.dispatch(event.type);
  document.querySelector = (selector) => (selector === '.main' ? main : null);
  const localStorage = {
    getItem(key) {
      if (storageThrows) throw new Error('blocked');
      return saved.has(key) ? saved.get(key) : null;
    },
    setItem(key, value) {
      if (storageThrows) throw new Error('blocked');
      saved.set(key, value);
    },
  };
  const context = {
    document,
    localStorage,
    trackEvent: (name, params) => tracked.push({ name, ...params }),
    Event: class { constructor(type) { this.type = type; } },
  };
  const switched = [];
  const felt = [];
  context.AppHaptics = new Proxy({}, { get: (_, moment) => () => felt.push(moment) });
  Object.assign(context, motionGlobals);
  context.matchMedia = () => ({ matches: phone });
  if (phone) {
    context.switchMobileTab = (tab, via) => switched.push({ tab, via });
  }
  const animations = [];
  if (motion) {
    // The holds stay real; every slide is 280ms.
    context.readMotionMs = token => (/^--duration-(hold|after-hold)/.test(token) ? motionGlobals.readMotionMs(token) : 280);
    context.readMotionEase = () => 'ease';
    context.isMotionReduced = () => false;
    context.getComputedStyle = () => ({ getPropertyValue: () => '24px' });
    panel.animate = (frames, options) => {
      let finish;
      const animation = {
        frames, options, cancelled: false,
        finished: new Promise((resolve) => { finish = resolve; }),
        cancel() { this.cancelled = true; },
      };
      animation.finish = () => finish(animation);
      animations.push(animation);
      return animation;
    };
  }
  context.window = context;
  const windowListeners = {};
  context.addEventListener = (type, listener) => (windowListeners[type] ||= []).push(listener);
  const fireWindow = (type, event = {}) => {
    for (const listener of windowListeners[type] || []) listener({ timeStamp: 0, ...event });
  };
  const timers = [];
  context.setTimeout = (callback) => timers.push(callback);
  context.clearTimeout = () => { timers.length = 0; };
  const runTimers = () => { for (const callback of timers.splice(0)) callback(); };
  vm.createContext(context);
  loadMobileView(context);
  vm.runInContext(readFile('rhymes-close.js'), context);
  const pressKey = (target, key) => document.dispatch('keydown', { key, target });
  const showWord = (detail) => document.dispatch(WORD_SHOWN_EVENT, { detail });
  return {
    context, main, panel, closeBtn, sortOption, lyrics, chip, chipWord, chipNote,
    saved, tracked, pressKey, showWord, results, groupHeader, lookup, sortMenu, switched, document, animations, fireWindow, runTimers, felt,
  };
}

describe('closing the rhymes panel', () => {
  it('starts open when nothing was saved', () => {
    const page = loadPage();
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
    assert.equal(page.context.RhymesPanel.isOpen(), true);
  });

  it('closes from the X, remembers it and hands focus back to the lyrics', () => {
    const page = loadPage();
    page.closeBtn.dispatch('click');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
    assert.equal(page.saved.get(STORAGE_KEY), '0');
    assert.equal(page.lyrics.focused, true);
    assert.deepEqual(page.tracked, [{ name: 'rhymes_panel_close', via: 'x' }]);
  });

  it('closes on Esc while focus is in the panel', () => {
    const page = loadPage();
    page.pressKey(page.closeBtn, 'Escape');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
    assert.deepEqual(page.tracked, [{ name: 'rhymes_panel_close', via: 'esc' }]);
  });

  it('ignores Esc while writing, so the panel never vanishes mid-line', () => {
    const page = loadPage();
    page.pressKey(page.lyrics, 'Escape');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
  });

  it('leaves the panel open when Esc only closes the sort menu', () => {
    const page = loadPage();
    page.pressKey(page.sortOption, 'Escape');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
  });

  it('stays closed after a reload', () => {
    const page = loadPage({ stored: '0' });
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
    assert.equal(page.context.RhymesPanel.isOpen(), false);
  });

  it('still opens and closes when storage is blocked, starting open', () => {
    const page = loadPage({ storageThrows: true });
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
    page.closeBtn.dispatch('click');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
    page.chip.dispatch('click');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
  });
});

describe('the chip over the lyrics', () => {
  it('opens the panel, remembers it, focuses the X and counts the open', () => {
    const page = loadPage({ stored: '0' });
    page.chip.dispatch('click');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
    assert.equal(page.saved.get(STORAGE_KEY), '1');
    assert.equal(page.closeBtn.focused, true);
    assert.deepEqual(page.tracked, [{ name: 'rhymes_panel_open', via: 'chip' }]);
  });

  // An iPhone tap doesn't focus the chip, so WebKit would draw the keyboard
  // ring on the X when focus moves there. A tap or click has a detail of 1+.
  for (const phone of [true, false]) {
    it(`moves focus to the X with no ring after a tap or click (${phone ? 'phone' : 'desktop'})`, () => {
      const page = loadPage({ stored: '0', phone });
      page.chip.dispatch('click', { detail: 1 });
      assert.equal(page.closeBtn.focused, true);
      assert.equal(page.closeBtn.focusOptions && page.closeBtn.focusOptions.focusVisible, false);
    });
  }

  it('keeps the ring when the keyboard opens it (Enter, Space or the shortcut)', () => {
    const page = loadPage({ stored: '0', phone: true });
    page.chip.dispatch('click', { detail: 0 });
    assert.equal(page.closeBtn.focused, true);
    assert.notEqual(page.closeBtn.focusOptions && page.closeBtn.focusOptions.focusVisible, false);
  });

  // Taking the slide class off while the panel shows swaps its animation back
  // to the page-load settle, which replays from blank: the panel blinks.
  it('keeps the slide-in class until the panel is closed again', () => {
    const page = loadPage({ stored: '0' });
    page.chip.dispatch('click');
    assert.equal(page.main.classList.contains(OPENING_CLASS), true);
    page.panel.dispatch('animationend', { animationName: 'rhymes-panel-arrive' });
    assert.equal(page.main.classList.contains(OPENING_CLASS), true);
    page.closeBtn.dispatch('click');
    assert.equal(page.main.classList.contains(OPENING_CLASS), false);
  });

  it('starts by asking for a word', () => {
    const page = loadPage();
    assert.equal(page.chipWord.textContent, 'Rhymes');
    assert.equal(page.chipNote.textContent, 'Click a word in your lyrics');
    assert.equal(page.chip.attributes['aria-label'], 'Open rhymes');
  });

  it('names the word and its perfect rhymes as each word is shown', () => {
    const page = loadPage({ stored: '0' });
    page.showWord({ word: 'you', status: 'ready', perfectCount: 162 });
    assert.equal(page.chipWord.textContent, 'you');
    assert.equal(page.chipNote.textContent, '162 perfect rhymes');
    assert.equal(page.chip.attributes['aria-label'], 'Open rhymes for you');
    page.showWord({ word: 'night', status: 'ready', perfectCount: 1 });
    assert.equal(page.chipWord.textContent, 'night');
    assert.equal(page.chipNote.textContent, '1 perfect rhyme');
  });

  it('says when there are none, when the word is unknown and while loading', () => {
    const page = loadPage();
    page.showWord({ word: 'orange', status: 'ready', perfectCount: 0 });
    assert.equal(page.chipNote.textContent, 'No perfect rhymes');
    page.showWord({ word: 'zzxq', status: 'missing', perfectCount: null });
    assert.equal(page.chipNote.textContent, 'Not in the dictionary');
    page.showWord({ word: 'blue', status: 'pending', perfectCount: null });
    assert.equal(page.chipNote.textContent, 'Finding rhymes…');
  });

  it('goes back to asking for a word when the panel is reset', () => {
    const page = loadPage();
    page.showWord({ word: 'you', status: 'ready', perfectCount: 162 });
    page.showWord({ word: '', status: 'empty', perfectCount: null });
    assert.equal(page.chipWord.textContent, 'Rhymes');
    assert.equal(page.chipNote.textContent, 'Click a word in your lyrics');
  });

  it('a new word only updates the chip; the panel stays closed', () => {
    const page = loadPage({ stored: '0' });
    page.showWord({ word: 'you', status: 'ready', perfectCount: 162 });
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
  });
});

describe('app.js tells the chip what the panel holds', () => {
  const app = readFile('app.js');

  it('announces each shown word with its perfect rhyme count', () => {
    assert.match(app, /const WORD_SHOWN_EVENT = 'rhymes-word-shown';/);
    assert.match(app, /announceShownWord\(word, 'ready', results\.perfect\.length\)/);
    assert.match(app, /announceShownWord\(word, 'missing'\)/);
    assert.match(app, /announceShownWord\(word, 'pending'\)/);
    assert.match(app, /announceShownWord\('', 'empty'\)/);
  });

  it('no longer reopens the panel when a word is clicked', () => {
    assert.doesNotMatch(app, /lyric-word-clicked/);
    assert.doesNotMatch(readFile('rhymes-close.js'), /lyric-word-clicked/);
  });
});

// Each rule's selector with the at-rules it sits inside.
function cssRules(css) {
  const rules = [];
  const stack = [];
  let prelude = '';
  for (const ch of stripComments(css)) {
    if (ch === '{') {
      const head = prelude.trim();
      stack.push(head);
      if (!head.startsWith('@')) rules.push({ selector: head, media: stack.slice(0, -1) });
      prelude = '';
    } else if (ch === '}') {
      stack.pop();
      prelude = '';
    } else if (ch === ';') {
      prelude = '';
    } else {
      prelude += ch;
    }
  }
  return rules;
}

describe('phone layout is untouched', () => {
  const css = readFile('styles.css');

  it('every closed-panel rule sits inside the desktop media query', () => {
    const closedRules = cssRules(css).filter((rule) => rule.selector.includes(CLOSED_CLASS));
    assert.ok(closedRules.length >= 2, 'expected rules that hide the panel and show the chip');
    for (const rule of closedRules) {
      assert.ok(rule.media.some((media) => media.startsWith(DESKTOP_MEDIA)), `${rule.selector} is outside ${DESKTOP_MEDIA}`);
    }
  });

  it('the X and the chip are hidden outside desktop widths', () => {
    for (const name of ['rhymes-close-btn', 'rhymes-chip']) {
      const base = stripComments(css).match(new RegExp(`(?:^|\\n)\\.${name}\\s*\\{([^}]*)\\}`));
      assert.ok(base, `.${name} needs a base rule that hides it`);
      assert.match(base[1], /display:\s*none/);
    }
  });

  it('the page loads the script and has the X and the chip', () => {
    const html = readFile('index.html');
    assert.match(html, /<script src="rhymes-close\.js"><\/script>/);
    assert.match(html, /id="rhymes-close-btn"[^>]*aria-label="Close rhymes"/);
    assert.match(html, /<button[^>]*id="rhymes-chip"/);
    assert.match(html, /id="rhymes-chip-word"/);
    assert.match(html, /id="rhymes-chip-note"/);
  });
});

describe('tapping the blank space of the phone rhymes screen', () => {
  it('goes back to the lyrics from the empty space under the list', () => {
    const page = loadPage({ phone: true });
    page.panel.dispatch('click', { target: page.results });
    assert.deepEqual(page.switched, [{ tab: 'lyrics', via: 'blank' }]);
  });

  it('goes back from the bare panel too', () => {
    const page = loadPage({ phone: true });
    page.panel.dispatch('click');
    assert.deepEqual(page.switched, [{ tab: 'lyrics', via: 'blank' }]);
  });

  it('leaves taps on rows alone', () => {
    const page = loadPage({ phone: true });
    page.panel.dispatch('click', { target: page.groupHeader });
    assert.deepEqual(page.switched, []);
  });

  it('only puts the keyboard away when the lookup box is focused', () => {
    const page = loadPage({ phone: true });
    page.document.activeElement = page.lookup;
    page.panel.dispatch('click', { target: page.results });
    assert.deepEqual(page.switched, []);
    assert.equal(page.document.activeElement, null);
  });

  it('lets an open sort menu take the tap', () => {
    const page = loadPage({ phone: true });
    page.sortMenu.hidden = false;
    page.panel.dispatch('click', { target: page.results });
    assert.deepEqual(page.switched, []);
  });

  it('drops and fades the rhymes before showing the lyrics', async () => {
    const page = loadPage({ phone: true, motion: true });
    page.panel.dispatch('click', { target: page.results });
    page.panel.dispatch('click', { target: page.results });
    assert.equal(page.animations.length, 1);
    assert.deepEqual(page.switched, []);
    const [fade] = page.animations;
    assert.equal(fade.frames.at(-1).opacity, 0);
    assert.equal(fade.frames.at(-1).transform, 'translateY(24px)');
    fade.finish();
    await fade.finished;
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(page.switched, [{ tab: 'lyrics', via: 'blank' }]);
    assert.equal(fade.cancelled, true);
  });

  it('does nothing on desktop', () => {
    const page = loadPage();
    page.panel.dispatch('click', { target: page.results });
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
  });
});

describe('holding the phone chip to peek at the rhymes', () => {
  const touch = { pointerType: 'touch', clientX: 100, clientY: 700, timeStamp: 0 };

  it('shows the rhymes while held and goes back on letting go', () => {
    const page = loadPage({ phone: true });
    page.chip.dispatch('pointerdown', touch);
    assert.deepEqual(page.switched, []);
    page.runTimers();
    assert.deepEqual(page.switched, [{ tab: 'rhymes', via: 'peek' }]);
    page.fireWindow('touchend', { timeStamp: 900 });
    assert.deepEqual(page.switched, [
      { tab: 'rhymes', via: 'peek' },
      { tab: 'lyrics', via: 'peek' },
    ]);
  });

  it('keeps peeking when the browser cancels the pointer as the chip hides', () => {
    const page = loadPage({ phone: true });
    page.chip.dispatch('pointerdown', touch);
    page.runTimers();
    page.chip.dispatch('pointercancel');
    assert.equal(page.switched.length, 1);
    page.fireWindow('pointerup', { timeStamp: 900 });
    assert.equal(page.switched.at(-1).tab, 'lyrics');
  });

  it('swallows the click that follows a peek', () => {
    const page = loadPage({ phone: true });
    page.chip.dispatch('pointerdown', touch);
    page.runTimers();
    page.fireWindow('touchend', { timeStamp: 900 });
    let stopped = false;
    page.chip.dispatch('click', { timeStamp: 950, stopImmediatePropagation: () => { stopped = true; } });
    assert.equal(stopped, true);
  });

  it('bumps as the peek opens and again, lighter, as it lets go, each readied ahead', () => {
    const page = loadPage({ phone: true });
    page.chip.dispatch('pointerdown', touch);
    assert.deepEqual(page.felt, ['prepareSnap']);
    page.runTimers();
    assert.deepEqual(page.felt, ['prepareSnap', 'snap', 'prepareTap']);
    page.fireWindow('touchend', { timeStamp: 900 });
    assert.deepEqual(page.felt, ['prepareSnap', 'snap', 'prepareTap', 'tap']);
  });

  it('a quick tap does not peek', () => {
    const page = loadPage({ phone: true });
    page.chip.dispatch('pointerdown', touch);
    page.fireWindow('touchend', { timeStamp: 100 });
    page.runTimers();
    assert.deepEqual(page.switched, []);
  });

  it('a finger that moves away is scrolling, not peeking', () => {
    const page = loadPage({ phone: true });
    page.chip.dispatch('pointerdown', touch);
    page.chip.dispatch('pointermove', { clientX: 100, clientY: 660 });
    page.runTimers();
    assert.deepEqual(page.switched, []);
  });

  it('rises the rhymes in from below', () => {
    const page = loadPage({ phone: true, motion: true });
    page.chip.dispatch('pointerdown', touch);
    page.runTimers();
    const [rise] = page.animations;
    assert.equal(rise.frames[0].opacity, 0);
    assert.equal(rise.frames[0].transform, 'translateY(24px)');
    assert.equal(rise.frames.at(-1).opacity, 1);
  });

  it('does nothing with a mouse or on desktop', () => {
    const page = loadPage({ phone: true });
    page.chip.dispatch('pointerdown', { ...touch, pointerType: 'mouse' });
    page.runTimers();
    const desktop = loadPage();
    desktop.chip.dispatch('pointerdown', touch);
    desktop.runTimers();
    assert.deepEqual(page.switched, []);
    assert.equal(desktop.context.RhymesPanel.isOpen(), true);
  });
});

// Safari scrolls the page to show whatever takes focus. The X is still off
// the right edge as the panel slides in, so the lyrics were shoved sideways.
describe('focus on the X as the rhymes open', () => {
  for (const phone of [false, true]) {
    for (const [how, event] of [['a click', { detail: 1 }], ['the keyboard', { detail: 0 }]]) {
      it(`does not scroll the lyrics, by ${how}, ${phone ? 'on a phone' : 'on a computer'}`, () => {
        const page = loadPage({ stored: '0', phone });
        page.chip.dispatch('click', event);
        assert.equal(page.closeBtn.focused, true);
        assert.equal(page.closeBtn.focusOptions.preventScroll, true);
      });
    }
  }

  it('keeps the ring for the keyboard and none for a click', () => {
    const clicked = loadPage({ stored: '0' });
    clicked.chip.dispatch('click', { detail: 1 });
    assert.equal(clicked.closeBtn.focusOptions.focusVisible, false);
    const typed = loadPage({ stored: '0' });
    typed.chip.dispatch('click', { detail: 0 });
    assert.equal('focusVisible' in typed.closeBtn.focusOptions, false);
  });
});
