// coach-tour.js walks a first-time visitor through the sample. Its rhyme step
// asks them to click a word and moves on once the editor reports the pick.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const TOUR_SOURCE = readFileSync(new URL('../coach-tour.js', import.meta.url), 'utf8');
const VERSE_SOURCE = readFileSync(new URL('../sample-verse.js', import.meta.url), 'utf8');
const START_DELAY_MS = 600;
const VISIBLE_RECT = { left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30 };
const RHYMES_PICKED = 'rhymes-picked';

class FakeClassList {
  constructor() {
    this.names = new Set();
  }

  add(...names) {
    names.forEach((name) => this.names.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.names.delete(name));
  }

  contains(name) {
    return this.names.has(name);
  }

  toggle(name, isOn) {
    if (isOn) this.names.add(name);
    else this.names.delete(name);
  }
}

class FakeElement {
  constructor() {
    this.classList = new FakeClassList();
    this.style = {};
    this.children = [];
    this.listeners = {};
    this.textContent = '';
    this.hidden = false;
    this.offsetWidth = 200;
    this.offsetHeight = 100;
  }

  addEventListener(type, listener) {
    (this.listeners[type] ||= []).push(listener);
  }

  removeEventListener(type, listener) {
    this.listeners[type] = (this.listeners[type] || []).filter((each) => each !== listener);
  }

  fire(type, event = {}) {
    for (const listener of this.listeners[type] || []) listener(event);
  }

  replaceChildren(...children) {
    this.children = children;
  }

  focus() {}

  querySelectorAll() {
    return [];
  }
}

// A page whose every selector is on screen, except the phone's tabs on a wide
// screen. `isRhymesTabOpen` puts a phone on the Rhymes tab.
function loadTour({ isTouch = false, isPhone = false, isRhymesTabOpen = false } = {}) {
  const els = {};
  const named = ['coach-tour', 'coach-title', 'coach-text', 'coach-back', 'coach-next', 'coach-skip', 'lyrics'];
  named.forEach((id) => { els[id] = new FakeElement(); });
  els['coach-tour'].hidden = true;
  const parts = {
    '.coach-spot': new FakeElement(),
    '.coach-steps': new FakeElement(),
    '.coach-card': new FakeElement(),
    '.coach-count': new FakeElement(),
  };
  els['coach-tour'].querySelector = (selector) => parts[selector];
  els['coach-tour'].querySelectorAll = () => [0, 1, 2, 3].map(() => new FakeElement());

  const events = [];
  const timers = [];
  const document = new FakeElement();
  document.getElementById = (id) => els[id];
  document.createElement = () => new FakeElement();
  const isShown = (selector) => {
    if (selector.includes('show-rhymes')) return isPhone && isRhymesTabOpen;
    if (selector.includes('.mobile-tab')) return isPhone;
    return selector !== '.modal-overlay.open';
  };
  document.querySelector = (selector) => (isShown(selector) ? new FakeElement() : null);
  document.querySelectorAll = (selector) => selector.split(',')
    .filter((each) => isShown(each.trim()))
    .map(() => ({ getBoundingClientRect: () => VISIBLE_RECT }));
  const sandbox = {
    document,
    window: new FakeElement(),
    localStorage: { getItem: () => null, setItem() {} },
    trackEvent: (name, params) => events.push({ name, params }),
    setTimeout: (callback) => timers.push(callback),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    innerWidth: 1440,
    innerHeight: 900,
    Element: FakeElement,
    HTMLTextAreaElement: class {},
  };
  sandbox.window.matchMedia = () => ({ matches: isTouch });
  sandbox.window.switchedTabs = [];
  sandbox.window.switchMobileTab = (tab) => sandbox.window.switchedTabs.push(tab);
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(VERSE_SOURCE, sandbox);
  vm.runInContext(TOUR_SOURCE, sandbox);
  return { sandbox, els, parts, events, timers, document };
}

// The tour's timer starts once the modules have run, which DOMContentLoaded
// marks; the await lets that promise's callback land.
async function finishLoading(page) {
  page.document.fire('DOMContentLoaded');
  await new Promise((done) => setImmediate(done));
  page.timers.forEach((callback) => callback());
}

async function openSampleTour(page) {
  page.sandbox.window.startCoachTour('sample');
  await finishLoading(page);
}

function pressNextUntilTitle(page, title) {
  for (let guard = 0; guard < 12 && page.els['coach-title'].textContent !== title; guard++) {
    page.els['coach-next'].fire('click');
  }
}

describe('the tour start', () => {
  it('waits for the splash to lift before it counts down', async () => {
    const page = loadTour();
    const classes = new Set(['is-splashing']);
    page.document.documentElement = { classList: { contains: (name) => classes.has(name) } };
    page.sandbox.window.startCoachTour('sample');
    page.document.fire('DOMContentLoaded');
    await new Promise((done) => setImmediate(done));
    assert.deepEqual(page.timers, []);
    page.document.fire('splash-lifted');
    await new Promise((done) => setImmediate(done));
    assert.equal(page.timers.length, 1);
  });

  it('waits for the modules before it opens', () => {
    const page = loadTour();
    page.sandbox.window.startCoachTour('sample');
    assert.deepEqual(page.timers, []);
  });

  it('stays shut when an invite link, read by a later module, holds it', async () => {
    const page = loadTour();
    page.sandbox.window.startCoachTour('sample');
    page.sandbox.window.isTourHeld = true;
    await finishLoading(page);
    assert.equal(page.els['coach-tour'].hidden, true);
  });
});

// The pad had focus before the tour, and the tour's card takes it.
async function openTourOverFocusedPad() {
  const page = loadTour();
  const pad = new FakeElement();
  pad.isConnected = true;
  pad.focusCount = 0;
  pad.focus = () => { pad.focusCount += 1; };
  page.document.body = new FakeElement();
  page.document.activeElement = pad;
  page.els['coach-tour'].contains = (el) => el === page.parts['.coach-card'];
  page.sandbox.window.startCoachTour('word', 'love');
  await finishLoading(page);
  page.document.activeElement = page.parts['.coach-card'];
  return { page, pad };
}

function skipTour(page) {
  page.els['coach-skip'].fire('click');
  page.els['coach-tour'].fire('animationend', { target: page.els['coach-tour'] });
}

describe('focus around the tour', () => {
  it('goes back to the pad once the tour ends', async () => {
    const { page, pad } = await openTourOverFocusedPad();
    skipTour(page);
    assert.equal(pad.focusCount, 1);
  });

  it('stays where the writer put it during the tour', async () => {
    const { page, pad } = await openTourOverFocusedPad();
    page.document.activeElement = new FakeElement();
    skipTour(page);
    assert.equal(pad.focusCount, 0);
  });
});

describe('the sample tour rhyme step', () => {
  it('asks for a click and still offers Next', async () => {
    const page = loadTour();
    await openSampleTour(page);
    pressNextUntilTitle(page, 'Try a rhyme');
    assert.equal(page.els['coach-title'].textContent, 'Try a rhyme');
    assert.match(page.els['coach-text'].textContent, /^Click "door" to see what rhymes/);
    assert.equal(page.els['coach-next'].hidden, false);
    page.els['coach-next'].fire('click');
    assert.equal(page.els['coach-title'].textContent, 'Rhymes');
  });

  it('says tap on a touch screen', async () => {
    const page = loadTour({ isTouch: true });
    await openSampleTour(page);
    pressNextUntilTitle(page, 'Try a rhyme');
    assert.match(page.els['coach-text'].textContent, /^Tap "door"/);
  });

  it('moves on when the editor reports a rhyme pick', async () => {
    const page = loadTour();
    await openSampleTour(page);
    pressNextUntilTitle(page, 'Try a rhyme');
    page.document.fire(RHYMES_PICKED);
    assert.equal(page.els['coach-title'].textContent, 'Rhymes');
    assert.equal(page.els['coach-next'].hidden, false);
  });

  it('ignores a rhyme pick on any other step', async () => {
    const page = loadTour();
    await openSampleTour(page);
    const firstTitle = page.els['coach-title'].textContent;
    page.document.fire(RHYMES_PICKED);
    assert.equal(page.els['coach-title'].textContent, firstTitle);
  });

  it('moves on with the right arrow key like any step', async () => {
    const page = loadTour();
    await openSampleTour(page);
    pressNextUntilTitle(page, 'Try a rhyme');
    page.document.fire('keydown', { key: 'ArrowRight', target: {} });
    assert.equal(page.els['coach-title'].textContent, 'Rhymes');
  });

  it('keeps the sample tour to four steps', async () => {
    const page = loadTour();
    await openSampleTour(page);
    const stepCount = page.events.find((each) => each.name === 'tour_started').params.steps;
    assert.equal(stepCount, 4);
  });
});

describe('the sample tour on a phone', () => {
  it('offers Next on the rhyme step, so tapping the word is not the only way on', async () => {
    const page = loadTour({ isTouch: true, isPhone: true });
    await openSampleTour(page);
    pressNextUntilTitle(page, 'Try a rhyme');
    assert.equal(page.els['coach-next'].hidden, false);
    page.els['coach-next'].fire('click');
    assert.equal(page.els['coach-title'].textContent, 'Rhymes');
  });

  it('still moves on when the word is tapped', async () => {
    const page = loadTour({ isTouch: true, isPhone: true });
    await openSampleTour(page);
    pressNextUntilTitle(page, 'Try a rhyme');
    page.document.fire(RHYMES_PICKED);
    assert.equal(page.els['coach-title'].textContent, 'Rhymes');
  });

  it('lets the Rhymes tab be tapped on the rhymes step', async () => {
    const page = loadTour({ isTouch: true, isPhone: true });
    await openSampleTour(page);
    pressNextUntilTitle(page, 'Rhymes');
    assert.equal(page.parts['.coach-spot'].classList.contains('is-live'), true);
    assert.match(page.els['coach-text'].textContent, /^Your rhymes are on this tab\. Tap it/);
  });

  it('keeps the tab dark on the steps that only point at it', async () => {
    const page = loadTour({ isTouch: true, isPhone: true });
    page.sandbox.window.startCoachTour('word', 'love');
    await finishLoading(page);
    assert.equal(page.els['coach-title'].textContent, 'Rhymes for "love"');
    assert.equal(page.parts['.coach-spot'].classList.contains('is-live'), false);
  });

  it('goes back to the Lyrics tab when it moves past the rhymes step', async () => {
    const page = loadTour({ isTouch: true, isPhone: true, isRhymesTabOpen: true });
    await openSampleTour(page);
    page.els['coach-next'].fire('click');
    assert.deepEqual([...page.sandbox.window.switchedTabs], ['lyrics']);
  });
});

describe('leaving the page mid-tour', () => {
  function tourEnds(page) {
    return page.events.filter((each) => each.name === 'tour_ended');
  }

  it('reports the step the visitor left on', async () => {
    const page = loadTour();
    await openSampleTour(page);
    page.els['coach-next'].fire('click');
    page.sandbox.window.fire('pagehide');
    const ends = tourEnds(page);
    assert.equal(ends.length, 1);
    assert.equal(ends[0].params.trigger, 'left');
    assert.equal(ends[0].params.step, 2);
  });

  it('sends nothing when the tour never opened', () => {
    const page = loadTour();
    page.sandbox.window.fire('pagehide');
    assert.deepEqual(tourEnds(page), []);
  });

  it('sends nothing more after the tour was skipped', async () => {
    const page = loadTour();
    await openSampleTour(page);
    page.els['coach-skip'].fire('click');
    page.sandbox.window.fire('pagehide');
    assert.deepEqual(tourEnds(page).map((each) => each.params.trigger), ['skipped']);
  });
});

describe('the first-visit tour on a blank page', () => {
  async function openFirstTour(page) {
    page.sandbox.window.startCoachTour('first');
    await finishLoading(page);
  }

  // The example, or a signed-in writer's page, filling the pad.
  function fillPad(page) {
    page.els.lyrics.value = 'I left the porch light on for you';
    page.els.lyrics.fire('input', { isTrusted: false });
  }

  function typeALetter(page) {
    page.els.lyrics.fire('input', { isTrusted: true });
  }

  function tourEnds(page) {
    return page.events.filter((each) => each.name === 'tour_ended');
  }

  it('opens on the page being theirs', async () => {
    const page = loadTour({ isTouch: true });
    await openFirstTour(page);
    assert.equal(page.els['coach-title'].textContent, 'This page is yours');
    assert.match(page.els['coach-text'].textContent, /^Tap the line and write/);
    assert.equal(page.parts['.coach-spot'].classList.contains('is-live'), true);
  });

  it('gets out of the way once they start writing', async () => {
    const page = loadTour();
    await openFirstTour(page);
    typeALetter(page);
    assert.deepEqual(tourEnds(page).map((each) => each.params.trigger), ['wrote']);
  });

  it('steps aside on a touch screen once the line is tapped, before the keyboard covers it', async () => {
    const page = loadTour({ isTouch: true, isPhone: true });
    await openFirstTour(page);
    page.els.lyrics.fire('focus');
    assert.deepEqual(tourEnds(page).map((each) => each.params.trigger), ['tapped_line']);
  });

  it('stays up on a desktop when the pad takes focus', async () => {
    const page = loadTour();
    await openFirstTour(page);
    page.els.lyrics.fire('focus');
    assert.deepEqual(tourEnds(page), []);
  });

  it('does not count text the app puts on the pad as writing', async () => {
    const page = loadTour();
    await openFirstTour(page);
    fillPad(page);
    assert.deepEqual(tourEnds(page), []);
  });

  it('never opens over writing that started first', async () => {
    const page = loadTour();
    page.sandbox.window.startCoachTour('first');
    typeALetter(page);
    await finishLoading(page);
    assert.equal(page.els['coach-tour'].hidden, true);
    assert.equal(page.events.some((each) => each.name === 'tour_started'), false);
  });

  it('moves on to the syllables when the pad fills by itself', async () => {
    const page = loadTour();
    await openFirstTour(page);
    fillPad(page);
    assert.equal(page.els['coach-title'].textContent, 'Syllables and rhymes');
  });

  it('offers no Back once the example has filled the blank page', async () => {
    const page = loadTour();
    await openFirstTour(page);
    const showsBlank = page.document.querySelector;
    page.document.querySelector = (selector) => (selector === '#lyrics:placeholder-shown'
      ? null : showsBlank(selector));
    fillPad(page);
    assert.equal(page.els['coach-back'].hidden, true);
  });

  it('keeps going past the first step when they type later', async () => {
    const page = loadTour();
    await openFirstTour(page);
    page.els['coach-next'].fire('click');
    typeALetter(page);
    assert.deepEqual(tourEnds(page), []);
  });

  it('tells a keyboard to just start typing', async () => {
    const page = loadTour();
    await openFirstTour(page);
    assert.match(page.els['coach-text'].textContent, /^Start typing your first line/);
  });

  it('leaves the caret in the pad on a desktop, so typing just works', async () => {
    const page = loadTour();
    let padFocus = 0;
    page.els.lyrics.focus = () => { padFocus += 1; };
    await openFirstTour(page);
    assert.equal(padFocus, 1);
  });

  it('does not reach for the pad on a touch screen, where it would raise the keyboard', async () => {
    const page = loadTour({ isTouch: true, isPhone: true });
    let padFocus = 0;
    page.els.lyrics.focus = () => { padFocus += 1; };
    await openFirstTour(page);
    assert.equal(padFocus, 0);
  });
});
