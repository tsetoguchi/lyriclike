// tab-swipe.js: on a phone, a swipe left on the lyrics slides the rhymes in
// from the right with the finger, and a swipe right slides them back off,
// from the left edge too. Let go past half the width, or flick, and it
// switches; otherwise it springs back. On the lyrics, edge swipes are the
// sidebar's; the open sidebar, the tour, sideways scrollers and a text
// selection all keep their own swipes.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../tab-swipe.js', import.meta.url), 'utf8');
const WIDTH = 400;

function makeClassList(initial = []) {
  const names = new Set(initial);
  return {
    contains: name => names.has(name),
    add: (...list) => list.forEach(name => names.add(name)),
    remove: (...list) => list.forEach(name => names.delete(name)),
  };
}

function makeStyle() {
  const style = {
    transform: '',
    props: {},
    setProperty: (name, value) => { style.props[name] = value; },
    removeProperty: name => {
      if (name === 'transform') style.transform = '';
      delete style.props[name];
    },
  };
  return style;
}

function makePanel() {
  const settle = { animationName: 'page-settle', finished: false, finish() { this.finished = true; } };
  return { style: makeStyle(), settle, getAnimations: () => [settle] };
}

function makeElement(parent = null) {
  return { parentElement: parent, scrollWidth: 100, clientWidth: 100 };
}

// options: { tab, isPhone, isSidebarOpen, isTourOpen, hasSelection, isWideRow,
//            isPreviewSwiping, hasSidePanel }
function startTabs(options = {}) {
  const {
    tab = 'lyrics', isPhone = true, isSidebarOpen = false, isTourOpen = false,
    hasSelection = false, isWideRow = false, isPreviewSwiping = false, hasSidePanel = false,
  } = options;
  const mainEl = makeElement();
  mainEl.classList = makeClassList([`show-${tab}`, ...(hasSidePanel ? ['has-side-panel'] : [])]);
  mainEl.offsetWidth = WIDTH;
  const rowEl = makeElement(mainEl);
  if (isWideRow) rowEl.scrollWidth = 400;
  const targetEl = makeElement(rowEl);
  mainEl.contains = node => [mainEl, rowEl, targetEl].includes(node);
  const lyricsPanel = makePanel();
  const rhymesPanel = makePanel();
  const body = { classList: makeClassList(), style: makeStyle() };
  const switched = [];
  const felt = [];
  const handlers = {};
  const timers = [];
  const window = {
    matchMedia: () => ({ matches: isPhone }),
    Sidebar: { isOpen: () => isSidebarOpen },
    isCoachTourOpen: () => isTourOpen,
    switchMobileTab: (next, via) => {
      switched.push(next);
      window.lastVia = via;
      mainEl.classList.remove('show-lyrics', 'show-rhymes');
      mainEl.classList.add(`show-${next}`);
    },
    PreviewSwipe: { isActive: () => isPreviewSwiping },
    readMotionMs: () => 280,
    AppHaptics: {
      startTicks: () => felt.push('start'), tick: () => felt.push('tick'), endTicks: () => felt.push('end'),
    },
  };
  const panels = { '.main': mainEl, '.lyrics-panel': lyricsPanel, '.rhymes-panel': rhymesPanel };
  const document = {
    body,
    querySelector: selector => panels[selector],
    getElementById: () => ({ selectionStart: 0, selectionEnd: hasSelection ? 4 : 0 }),
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
  };
  const getComputedStyle = () => ({ overflowX: 'auto' });
  const setTimeout = fn => timers.push(fn);
  vm.runInNewContext(SOURCE, { window, document, getComputedStyle, setTimeout });
  const runTimers = () => {
    while (timers.length) timers.shift()();
  };
  return { window, handlers, switched, felt, targetEl, mainEl, body, lyricsPanel, rhymesPanel, runTimers };
}

const touch = (x, y = 400) => ({ clientX: x, clientY: y });

// Moves the finger from fromX to toX in `steps` even moves, `msPerStep` apart.
function drag(tabs, { fromX = 300, toX, dy = 0, steps = 8, msPerStep = 40, startAt = 1000 }) {
  let at = startAt;
  const prevented = [];
  tabs.handlers.touchstart({ touches: [touch(fromX)], target: tabs.targetEl, timeStamp: at });
  for (let i = 1; i <= steps; i++) {
    at += msPerStep;
    const x = fromX + ((toX - fromX) * i) / steps;
    tabs.handlers.touchmove({
      touches: [touch(x, 400 + (dy * i) / steps)], timeStamp: at,
      preventDefault: () => prevented.push(i),
    });
  }
  return { at, prevented };
}

function release(tabs, { toX, at, dy = 0 }) {
  tabs.handlers.touchend({ changedTouches: [touch(toX, 400 + dy)], timeStamp: at });
}

function swipe(tabs, options) {
  const { at } = drag(tabs, options);
  release(tabs, { toX: options.toX, at, dy: options.dy });
  tabs.runTimers();
}

const leftOf = panel => {
  const found = /translateX\((-?[\d.]+)px\)/.exec(panel.style.transform);
  return found ? Number(found[1]) : null;
};

describe('tabAfterRelease', () => {
  const next = options => startTabs().window.TabSwipe.tabAfterRelease({ width: WIDTH, speed: 0, ...options });

  it('switches when let go past half the width', () => {
    assert.equal(next({ tab: 'lyrics', dx: -220 }), 'rhymes');
    assert.equal(next({ tab: 'rhymes', dx: 220 }), 'lyrics');
  });

  it('stays when let go short of half', () => {
    assert.equal(next({ tab: 'lyrics', dx: -150 }), null);
    assert.equal(next({ tab: 'rhymes', dx: 150 }), null);
  });

  it('switches on a quick flick however short, and a flick back keeps it', () => {
    assert.equal(next({ tab: 'lyrics', dx: -70, speed: -0.7 }), 'rhymes');
    assert.equal(next({ tab: 'rhymes', dx: 70, speed: 0.7 }), 'lyrics');
    assert.equal(next({ tab: 'lyrics', dx: -250, speed: 0.8 }), null);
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
    assert.deepEqual(lefts, [380, 350, 300, 250]);
    assert.ok(tabs.mainEl.classList.contains('is-tab-swiping'));
    assert.ok(tabs.body.classList.contains('is-tab-swiping'));
  });

  it('moves the lyrics a little the same way underneath, as iOS does', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 300, toX: 100 });
    // Half covered: the lyrics sit 30% of half the width to the left.
    assert.equal(leftOf(tabs.lyricsPanel), -60);
    assert.equal(tabs.body.style.props['--tab-swipe-cover'], '0.5');
  });

  it('slides the open rhymes off to the right as the finger moves right', () => {
    const tabs = startTabs({ tab: 'rhymes' });
    drag(tabs, { fromX: 100, toX: 180 });
    assert.equal(leftOf(tabs.rhymesPanel), 80);
  });

  it('never moves the rhymes past either edge', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 350, toX: -200 });
    assert.equal(leftOf(tabs.rhymesPanel), 0);
    const back = startTabs({ tab: 'rhymes' });
    drag(back, { fromX: 10, toX: 700 });
    assert.equal(leftOf(back.rhymesPanel), WIDTH);
  });

  it('stops the page scrolling under a sideways drag', () => {
    const tabs = startTabs();
    const { prevented } = drag(tabs, { fromX: 300, toX: 100 });
    assert.ok(prevented.length >= 7);
  });

  it('leaves a vertical drag alone', () => {
    const tabs = startTabs();
    const { prevented } = drag(tabs, { fromX: 300, toX: 290, dy: 200 });
    assert.deepEqual(prevented, []);
    assert.equal(tabs.rhymesPanel.style.transform, '');
  });

  it('ticks once as the drag crosses half way', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 350, toX: 50 });
    assert.deepEqual(tabs.felt, ['start', 'tick']);
  });
});

describe('letting go', () => {
  it('opens the rhymes past half way, and says a swipe did it', () => {
    const tabs = startTabs();
    swipe(tabs, { fromX: 350, toX: 100, msPerStep: 100 });
    assert.deepEqual(tabs.switched, ['rhymes']);
    assert.equal(tabs.window.lastVia, 'swipe');
  });

  it('opens on a short quick flick', () => {
    const tabs = startTabs();
    swipe(tabs, { fromX: 300, toX: 220, steps: 4, msPerStep: 16 });
    assert.deepEqual(tabs.switched, ['rhymes']);
  });

  it('springs back to the lyrics short of half way', () => {
    const tabs = startTabs();
    const { at } = drag(tabs, { fromX: 300, toX: 200, msPerStep: 100 });
    release(tabs, { toX: 200, at });
    assert.equal(leftOf(tabs.rhymesPanel), WIDTH, 'heads back off to the right');
    assert.ok(tabs.mainEl.classList.contains('is-tab-settling'));
    tabs.runTimers();
    assert.deepEqual(tabs.switched, []);
  });

  it('carries on to fully open from where the finger let go', () => {
    const tabs = startTabs();
    const { at } = drag(tabs, { fromX: 350, toX: 100, msPerStep: 100 });
    release(tabs, { toX: 100, at });
    assert.equal(leftOf(tabs.rhymesPanel), 0);
    assert.equal(tabs.body.style.props['--tab-swipe-cover'], '1');
    assert.deepEqual(tabs.switched, [], 'the switch waits for the slide to end');
    assert.deepEqual(tabs.felt.slice(-1), ['end']);
  });

  it('goes back to the lyrics on a swipe right over the rhymes', () => {
    const tabs = startTabs({ tab: 'rhymes' });
    swipe(tabs, { fromX: 50, toX: 300, msPerStep: 100 });
    assert.deepEqual(tabs.switched, ['lyrics']);
  });

  it('cleans up after the slide: no classes, no inline moves, no replayed fade', () => {
    const tabs = startTabs();
    swipe(tabs, { fromX: 350, toX: 100, msPerStep: 100 });
    assert.ok(!tabs.mainEl.classList.contains('is-tab-swiping'));
    assert.ok(!tabs.mainEl.classList.contains('is-tab-settling'));
    assert.ok(!tabs.body.classList.contains('is-tab-swiping'));
    assert.equal(tabs.rhymesPanel.style.transform, '');
    assert.equal(tabs.lyricsPanel.style.transform, '');
    assert.equal(tabs.body.style.props['--tab-swipe-cover'], undefined);
    assert.ok(tabs.rhymesPanel.settle.finished, 'the panel fade is skipped: the slide already showed it');
  });

  it('springs back if the touch is cancelled', () => {
    const tabs = startTabs();
    drag(tabs, { fromX: 350, toX: 100 });
    tabs.handlers.touchcancel();
    assert.equal(leftOf(tabs.rhymesPanel), WIDTH);
    tabs.runTimers();
    assert.deepEqual(tabs.switched, []);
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
      assert.equal(tabs.rhymesPanel.style.transform, '', JSON.stringify(options));
    }
  });

  it('leaves a swipe inside a row that scrolls sideways to that row', () => {
    const tabs = startTabs({ isWideRow: true });
    swipe(tabs, { fromX: 350, toX: 50 });
    assert.deepEqual(tabs.switched, []);
  });

  it('ignores a new touch while the last swipe is still sliding', () => {
    const tabs = startTabs();
    const { at } = drag(tabs, { fromX: 350, toX: 100, msPerStep: 100 });
    release(tabs, { toX: 100, at });
    drag(tabs, { fromX: 300, toX: 200 });
    assert.equal(leftOf(tabs.rhymesPanel), 0, 'the slide carries on untouched');
  });
});
