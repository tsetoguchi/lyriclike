// tab-swipe.js: on a phone, a swipe left on the lyrics slides the rhymes in
// from the right with the finger, and a swipe right slides them back off,
// from the left edge too. Let go, they spring to the end the finger was
// throwing them toward, on the sidebar's spring (spring.js), and can be
// caught mid-spring. On the lyrics, edge swipes are the sidebar's; the open
// sidebar, the tour, sideways scrollers and a text selection all keep their
// own swipes, but a sidebar heading shut is out of the way.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';
import { loadMobileView } from '../support/mobile-view.mjs';

const SOURCE = readFileSync(new URL('../../tab-swipe.js', import.meta.url), 'utf8');
const SPRING_SOURCE = readFileSync(new URL('../../spring.js', import.meta.url), 'utf8');
const SWIPE_SOURCE = readFileSync(new URL('../../swipe.js', import.meta.url), 'utf8');
const WIDTH = 400;
const FRAME_MS = 1000 / 60;

function makeClassList(initial = []) {
  const names = new Set(initial);
  return {
    contains: name => names.has(name),
    add: (...list) => list.forEach(name => names.add(name)),
    remove: (...list) => list.forEach(name => names.delete(name)),
  };
}

function makeStyle() {
  const style = {};
  Object.defineProperty(style, 'removeProperty', { value: name => { delete style[name]; } });
  return style;
}

function makeLayer() {
  const settle = { animationName: 'page-settle', finished: false, finish() { this.finished = true; } };
  return { style: makeStyle(), settle, getAnimations: () => [settle] };
}

function makeElement(parent = null) {
  return { parentElement: parent, scrollWidth: 100, clientWidth: 100 };
}

// options: { tab, isPhone, isSidebarOpen, isSidebarShutting, isTourOpen,
//            hasSelection, isWideRow, isPreviewSwiping, hasSidePanel }
function startTabs(options = {}) {
  const {
    tab = 'lyrics', isPhone = true, isSidebarOpen = false, isSidebarShutting = false, isTourOpen = false,
    hasSelection = false, isWideRow = false, isPreviewSwiping = false, hasSidePanel = false,
  } = options;
  const mainEl = makeElement();
  mainEl.classList = makeClassList([`show-${tab}`, ...(hasSidePanel ? ['has-side-panel'] : [])]);
  mainEl.offsetWidth = WIDTH;
  const rowEl = makeElement(mainEl);
  if (isWideRow) rowEl.scrollWidth = 400;
  const targetEl = makeElement(rowEl);
  mainEl.contains = node => [mainEl, rowEl, targetEl].includes(node);
  const lyricsPanel = makeLayer();
  const rhymesPanel = makeLayer();
  const chip = makeLayer();
  const bar = makeLayer();
  const body = { classList: makeClassList() };
  const switched = [];
  const felt = [];
  const handlers = {};
  const window = {
    // An upright phone: the sideways question (mobile-view.js) says no.
    matchMedia: query => ({ matches: isPhone && !query.startsWith('(orientation') }),
    Sidebar: { isOpen: () => isSidebarOpen },
    SidebarSwipe: { isShutting: () => isSidebarShutting },
    isCoachTourOpen: () => isTourOpen,
    switchMobileTab: (next, via) => {
      switched.push(next);
      window.lastVia = via;
      mainEl.classList.remove('show-lyrics', 'show-rhymes');
      mainEl.classList.add(`show-${next}`);
    },
    PreviewSwipe: { isActive: () => isPreviewSwiping },
    AppHaptics: {
      startTicks: () => felt.push('start'), tick: () => felt.push('tick'), endTicks: () => felt.push('end'),
    },
  };
  const found = {
    '.main': mainEl, '.lyrics-panel': lyricsPanel, '.rhymes-panel': rhymesPanel, '.rhymes-chip': chip,
    '.bottom-nav': bar,
  };
  const document = {
    body,
    querySelector: selector => found[selector],
    getElementById: () => ({ selectionStart: 0, selectionEnd: hasSelection ? 4 : 0 }),
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
  };
  // One clock for events, performance.now() and the frames, as in a browser.
  const clock = { now: 0, frames: [] };
  const context = vm.createContext({
    window, document,
    getComputedStyle: () => ({ overflowX: 'auto' }),
    readMotionNumber: motionGlobals.readMotionNumber,
    requestAnimationFrame: callback => clock.frames.push(callback),
    cancelAnimationFrame: id => { clock.frames[id - 1] = null; },
    performance: { now: () => clock.now },
  });
  loadMobileView(context);
  vm.runInContext(SPRING_SOURCE, context);
  vm.runInContext(SWIPE_SOURCE, context);
  vm.runInContext(SOURCE, context);
  return { window, handlers, switched, felt, targetEl, mainEl, body, lyricsPanel, rhymesPanel, chip, bar, clock };
}

function runFrame(tabs) {
  const waiting = tabs.clock.frames;
  tabs.clock.frames = [];
  tabs.clock.now += FRAME_MS;
  for (const callback of waiting) if (callback) callback(tabs.clock.now);
  return waiting.filter(Boolean).length;
}

// Runs frames until nothing moves, and returns the rhymes' left each frame.
function runToRest(tabs, maxFrames = 600) {
  const lefts = [];
  for (let i = 0; i < maxFrames && runFrame(tabs) > 0; i++) lefts.push(leftOf(tabs.rhymesPanel));
  return lefts;
}

const touch = (x, y = 400) => ({ clientX: x, clientY: y });

// Moves the finger from fromX to toX in `steps` even moves, `msPerStep` apart,
// on the shared clock.
function drag(tabs, { fromX = 300, toX, dy = 0, steps = 8, msPerStep = 40 }) {
  const prevented = [];
  tabs.handlers.touchstart({ touches: [touch(fromX)], target: tabs.targetEl, timeStamp: tabs.clock.now });
  for (let i = 1; i <= steps; i++) {
    tabs.clock.now += msPerStep;
    const x = fromX + ((toX - fromX) * i) / steps;
    tabs.handlers.touchmove({
      touches: [touch(x, 400 + (dy * i) / steps)], timeStamp: tabs.clock.now,
      preventDefault: () => prevented.push(i),
    });
  }
  return { prevented };
}

function release(tabs, toX, dy = 0) {
  tabs.handlers.touchend({ changedTouches: [touch(toX, 400 + dy)], timeStamp: tabs.clock.now });
}

function swipe(tabs, options) {
  drag(tabs, options);
  release(tabs, options.toX, options.dy);
  return runToRest(tabs);
}

const leftOf = layer => {
  const found = /translateX\((-?[\d.]+)px\)/.exec(layer.style.transform || '');
  return found ? Number(found[1]) : null;
};

const isSteady = (lefts, direction) => lefts.every((x, i) => i === 0 || (x - lefts[i - 1]) * direction >= -0.5);

describe('tabAfterRelease', () => {
  const next = options => startTabs().window.TabSwipe.tabAfterRelease({ width: WIDTH, velocity: 0, ...options });

  it('at rest, comes to the nearer end', () => {
    assert.equal(next({ leftAt: 150 }), 'rhymes');
    assert.equal(next({ leftAt: 250 }), 'lyrics');
  });

  it('goes the way a flick was thrown, like the sidebar', () => {
    assert.equal(next({ leftAt: 330, velocity: -0.8 }), 'rhymes');
    assert.equal(next({ leftAt: 70, velocity: 0.8 }), 'lyrics');
    assert.equal(next({ leftAt: 150, velocity: 0.8 }), 'lyrics', 'a flick back keeps the lyrics');
  });
});

describe('isTabDrag', () => {
  const decide = options => startTabs().window.TabSwipe.isTabDrag(options);

  it('waits until the finger has moved a little', () => {
    assert.equal(decide({ tab: 'lyrics', dx: -5, dy: 2 }), null);
  });

  it('takes a sideways drag toward the other tab only', () => {
    assert.equal(decide({ tab: 'lyrics', dx: -30, dy: 4 }), true);
    assert.equal(decide({ tab: 'rhymes', dx: 30, dy: 4 }), true);
    assert.equal(decide({ tab: 'lyrics', dx: 30, dy: 4 }), false);
    assert.equal(decide({ tab: 'rhymes', dx: -30, dy: 4 }), false);
  });

  it('leaves a mostly vertical drag to the scroll', () => {
    assert.equal(decide({ tab: 'lyrics', dx: -20, dy: 18 }), false);
  });
});

describe('the rhymes follow the finger', () => {
  it('slides the rhymes in from the right edge as the finger moves left', () => {
    const tabs = startTabs();
    const lefts = [];
    tabs.handlers.touchstart({ touches: [touch(300)], target: tabs.targetEl, timeStamp: 0 });
    for (const x of [280, 250, 200, 150]) {
      tabs.handlers.touchmove({ touches: [touch(x)], timeStamp: 0, preventDefault() {} });
      lefts.push(leftOf(tabs.rhymesPanel));
    }
    // As with the sidebar, they move from where the finger crossed the
    // slop (280 here), so they never jump to catch up.
    assert.deepEqual(lefts, [400, 370, 320, 270]);
    assert.ok(tabs.mainEl.classList.contains('is-tab-swiping'));
    assert.ok(tabs.body.classList.contains('is-tab-swiping'));
  });

  it('moves the lyrics a little underneath and fades their chip and bar', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 300, toX: 100 });
    // Moved 175px from the crossing at 275: 43.75% covered, so the lyrics
    // sit 30% of that to the left and the chip and bar show the rest.
    assert.equal(leftOf(tabs.lyricsPanel), -52.5);
    assert.equal(tabs.chip.style.opacity, '0.5625');
    assert.equal(tabs.bar.style.opacity, '0.5625');
  });

  it('slides the open rhymes off to the right as the finger moves right', () => {
    const tabs = startTabs({ tab: 'rhymes' });
    drag(tabs, { fromX: 100, toX: 180 });
    assert.equal(leftOf(tabs.rhymesPanel), 70, 'from the crossing at 110');
  });

  it('never moves the rhymes past either edge', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 350, toX: -200 });
    assert.equal(leftOf(tabs.rhymesPanel), 0);
    const back = startTabs({ tab: 'rhymes' });
    drag(back, { fromX: 10, toX: 700 });
    assert.equal(leftOf(back.rhymesPanel), WIDTH);
  });

  it('stops the page scrolling under a sideways drag, and leaves a vertical one alone', () => {
    const tabs = startTabs();
    assert.ok(drag(tabs, { fromX: 300, toX: 100 }).prevented.length >= 7);
    const scroll = startTabs();
    assert.deepEqual(drag(scroll, { fromX: 300, toX: 290, dy: 200 }).prevented, []);
    assert.equal(scroll.rhymesPanel.style.transform, undefined);
  });

  it('plays no haptics as the drag crosses half way, as iOS\'s own swipes don\'t', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 350, toX: 50 });
    assert.deepEqual(tabs.felt, []);
  });
});

describe('letting go', () => {
  it('opens the rhymes past half way, and says a swipe did it', () => {
    const tabs = startTabs();
    const lefts = swipe(tabs, { fromX: 350, toX: 120, msPerStep: 100 });
    assert.deepEqual(tabs.switched, ['rhymes']);
    assert.equal(tabs.window.lastVia, 'swipe');
    assert.ok(isSteady(lefts.filter(x => x !== null), -1), 'never steps back on the way in');
  });

  it('opens on a short quick flick, carrying on at the finger\'s speed', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 300, toX: 220, steps: 5, msPerStep: 16 });
    release(tabs, 220);
    const atRelease = WIDTH - 64; // from the crossing at 284
    runFrame(tabs);
    assert.ok(leftOf(tabs.rhymesPanel) < atRelease - 10, 'the first frame keeps moving fast');
    runToRest(tabs);
    assert.deepEqual(tabs.switched, ['rhymes']);
  });

  it('springs back to the lyrics short of half way', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 300, toX: 200, msPerStep: 100 });
    release(tabs, 200);
    const lefts = runToRest(tabs).filter(x => x !== null);
    assert.ok(isSteady(lefts, 1), 'heads back off to the right without a step back');
    assert.deepEqual(tabs.switched, []);
  });

  it('goes back to the lyrics on a swipe right over the rhymes', () => {
    const tabs = startTabs({ tab: 'rhymes' });
    swipe(tabs, { fromX: 50, toX: 300, msPerStep: 100 });
    assert.deepEqual(tabs.switched, ['lyrics']);
  });

  it('cleans up at rest: no classes, no inline styles, no replayed fade', () => {
    const tabs = startTabs();
    swipe(tabs, { fromX: 350, toX: 100, msPerStep: 100 });
    assert.ok(!tabs.mainEl.classList.contains('is-tab-swiping'));
    assert.ok(!tabs.body.classList.contains('is-tab-swiping'));
    for (const layer of [tabs.rhymesPanel, tabs.lyricsPanel]) assert.equal(layer.style.transform, undefined);
    for (const layer of [tabs.chip, tabs.bar]) assert.equal(layer.style.opacity, undefined);
    assert.ok(tabs.rhymesPanel.settle.finished, 'the panel fade is skipped: the slide already showed it');
    assert.deepEqual(tabs.felt, [], 'a swipe plays no haptics');
  });

  it('springs back if the touch is cancelled', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 350, toX: 100 });
    tabs.handlers.touchcancel();
    runToRest(tabs);
    assert.deepEqual(tabs.switched, []);
  });
});

describe('caught mid-spring', () => {
  function midSpring() {
    const tabs = startTabs();
    drag(tabs, { fromX: 350, toX: 120, msPerStep: 100 });
    release(tabs, 120);
    for (let i = 0; i < 4; i++) runFrame(tabs);
    return tabs;
  }

  it('says it is moving until the rhymes rest, while the tab still names the old one', () => {
    const tabs = midSpring();
    assert.equal(tabs.window.TabSwipe.isMoving(), true);
    assert.equal(tabs.window.TabSwipe.currentTab(), 'lyrics');
    runToRest(tabs);
    assert.equal(tabs.window.TabSwipe.isMoving(), false);
    assert.equal(tabs.window.TabSwipe.currentTab(), 'rhymes');
  });

  it('holds still under the finger', () => {
    const tabs = midSpring();
    const seen = leftOf(tabs.rhymesPanel);
    tabs.handlers.touchstart({ touches: [touch(200)], target: tabs.targetEl, timeStamp: tabs.clock.now });
    for (let i = 0; i < 5; i++) runFrame(tabs);
    assert.ok(Math.abs(leftOf(tabs.rhymesPanel) - seen) <= 1);
    assert.deepEqual(tabs.switched, []);
  });

  it('moves either way from where it was caught, and settles from there', () => {
    const tabs = midSpring();
    const seen = leftOf(tabs.rhymesPanel);
    tabs.handlers.touchstart({ touches: [touch(200)], target: tabs.targetEl, timeStamp: tabs.clock.now });
    tabs.clock.now += 100;
    tabs.handlers.touchmove({ touches: [touch(260)], timeStamp: tabs.clock.now, preventDefault() {} });
    assert.ok(Math.abs(leftOf(tabs.rhymesPanel) - seen) < 0.01, 'no jump as the drag takes over');
    tabs.clock.now += 400;
    tabs.handlers.touchmove({ touches: [touch(390)], timeStamp: tabs.clock.now, preventDefault() {} });
    release(tabs, 390);
    runToRest(tabs);
    assert.deepEqual(tabs.switched, [], 'pulled back off, the lyrics stay');
  });

  it('settles from where it was held when the finger just lifts', () => {
    const tabs = midSpring();
    tabs.handlers.touchstart({ touches: [touch(200)], target: tabs.targetEl, timeStamp: tabs.clock.now });
    release(tabs, 200);
    runToRest(tabs);
    assert.deepEqual(tabs.switched, ['rhymes']);
  });
});

describe('who gets the swipe', () => {
  it('leaves a swipe from the left edge to the sidebar while the lyrics are up', () => {
    const tabs = startTabs({ tab: 'lyrics' });
    swipe(tabs, { fromX: 10, toX: 300 });
    assert.deepEqual(tabs.switched, []);
  });

  it('goes back from the rhymes on a swipe right at the left edge, so the sidebar waits', () => {
    const tabs = startTabs({ tab: 'rhymes' });
    swipe(tabs, { fromX: 10, toX: 300, msPerStep: 100 });
    assert.deepEqual(tabs.switched, ['lyrics']);
  });

  it('does nothing off phones, with the sidebar, tour, side panel or a preview up, or text selected', () => {
    const cases = [
      { isPhone: false }, { isSidebarOpen: true }, { isTourOpen: true }, { hasSelection: true },
      { isPreviewSwiping: true }, { hasSidePanel: true },
    ];
    for (const options of cases) {
      const tabs = startTabs(options);
      swipe(tabs, { fromX: 350, toX: 50 });
      assert.deepEqual(tabs.switched, [], JSON.stringify(options));
      assert.equal(tabs.rhymesPanel.style.transform, undefined, JSON.stringify(options));
    }
  });

  it('takes a drag left while the sidebar is springing shut', () => {
    const tabs = startTabs({ isSidebarOpen: true, isSidebarShutting: true });
    swipe(tabs, { fromX: 350, toX: 50, msPerStep: 100 });
    assert.deepEqual(tabs.switched, ['rhymes']);
  });

  it('leaves a swipe inside a row that scrolls sideways to that row', () => {
    const tabs = startTabs({ isWideRow: true });
    swipe(tabs, { fromX: 350, toX: 50 });
    assert.deepEqual(tabs.switched, []);
  });
});
