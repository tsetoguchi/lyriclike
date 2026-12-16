// preview-swipe.js: on a phone, a drag right on a preview opened from the
// side panel, or on the side panel itself, slides it off and closes it,
// settling by distance or a flick, and springs back otherwise.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';
import { loadMobileView } from '../support/mobile-view.mjs';

const SOURCE = readFileSync(new URL('../../preview-swipe.js', import.meta.url), 'utf8');
const SWIPE_SOURCE = readFileSync(new URL('../../swipe.js', import.meta.url), 'utf8');
const PANEL_WIDTH = 400;
const SLOW_MS = 1000;
const SETTLE_MS = 280;

class FakeClassList {
  constructor(names = []) {
    this.names = new Set(names);
  }

  add(...names) {
    for (const name of names) this.names.add(name);
  }

  remove(...names) {
    for (const name of names) this.names.delete(name);
  }

  contains(name) {
    return this.names.has(name);
  }
}

class FakeStyle {
  setProperty(name, value) {
    this[name] = value;
  }

  removeProperty(name) {
    delete this[name];
  }
}

// options: { isPhone, isPreviewOpen, hasSidePanel, isSidebarOpen, isTourOpen,
// canSwipeFrom, isOnPanel, isOnSidePanel }. isOnPanel: the finger is on the
// lyrics panel, where a preview shows; isOnSidePanel: on the side panel.
function startSwipe(options = {}) {
  const {
    isPhone = true, isPreviewOpen = true, hasSidePanel = true, isSidebarOpen = false,
    isTourOpen = false, canSwipeFrom = true, isOnPanel = true, isOnSidePanel = false,
  } = options;
  const panelEl = { style: new FakeStyle(), offsetWidth: PANEL_WIDTH };
  const sidePanelEl = { style: new FakeStyle(), offsetWidth: PANEL_WIDTH };
  const barEl = { style: new FakeStyle() };
  const bodyEl = { style: new FakeStyle() };
  const mainEl = { classList: new FakeClassList(hasSidePanel ? ['has-side-panel'] : []) };
  const targetEl = {
    closest: selector => ({
      '.lyrics-panel': isOnPanel ? panelEl : null, '.side-panel': isOnSidePanel ? sidePanelEl : null,
    })[selector] || null,
  };
  const handlers = {};
  const calls = [];
  const timers = [];
  const state = { isPreviewOpen, isSidePanelOpen: hasSidePanel };
  const window = {
    matchMedia: () => ({ matches: isPhone }),
    PagePreview: {
      isOpen: () => state.isPreviewOpen,
      close: () => {
        state.isPreviewOpen = false;
        calls.push('close');
      },
    },
    SidePanel: {
      isOpen: () => state.isSidePanelOpen,
      close: () => {
        state.isSidePanelOpen = false;
        calls.push('close-side-panel');
      },
    },
    Sidebar: { isOpen: () => isSidebarOpen },
    isCoachTourOpen: () => isTourOpen,
    TabSwipe: { canSwipeFrom: () => canSwipeFrom },
    readMotionMs: () => SETTLE_MS,
  };
  const document = {
    body: bodyEl,
    querySelector: selector => ({ '.main': mainEl, '#page-preview > :not(.preview-sheet)': barEl })[selector] || null,
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
  };
  const setTimeout = (run, ms) => {
    const timer = { run, ms };
    timers.push(timer);
    return timer;
  };
  const clearTimeout = timer => {
    const index = timers.indexOf(timer);
    if (index !== -1) timers.splice(index, 1);
  };
  // swipe.js runs first, as in index.html: the finger's side is shared.
  const context = vm.createContext({ window, document, setTimeout, clearTimeout, readMotionNumber: motionGlobals.readMotionNumber });
  loadMobileView(context);
  vm.runInContext(SWIPE_SOURCE, context);
  vm.runInContext(SOURCE, context);
  const runTimers = () => timers.splice(0).forEach(timer => timer.run());
  return { window, handlers, calls, timers, runTimers, panelEl, sidePanelEl, mainEl, targetEl, barEl, bodyEl };
}

function touchEvent(x, y, timeStamp, target) {
  let isPrevented = false;
  return {
    touches: [{ clientX: x, clientY: y }],
    timeStamp,
    target,
    preventDefault: () => {
      isPrevented = true;
    },
    get isPrevented() {
      return isPrevented;
    },
  };
}

// Drags from fromX through each x in path, then lets go at endMs.
function drag(swipe, { fromX, path, endMs = SLOW_MS, y = 200, dy = 0 }) {
  swipe.handlers.touchstart(touchEvent(fromX, y, 0, swipe.targetEl));
  const moves = path.map((x, index) => {
    const move = touchEvent(x, y + dy * (index + 1), (index + 1) * 10, swipe.targetEl);
    swipe.handlers.touchmove(move);
    return move;
  });
  swipe.handlers.touchend({ timeStamp: endMs });
  return moves;
}

describe('isClosedAfterRelease', () => {
  const settle = options => startSwipe().window.PreviewSwipe.isClosedAfterRelease(
    { width: PANEL_WIDTH, elapsedMs: SLOW_MS, ...options },
  );

  it('closes past half the width, and not short of it', () => {
    assert.equal(settle({ dx: 210 }), true);
    assert.equal(settle({ dx: 190 }), false);
  });

  it('a fast flick right closes however short', () => {
    assert.equal(settle({ dx: 60, elapsedMs: 100 }), true);
  });

  it('a flick back left keeps it open', () => {
    assert.equal(settle({ dx: -60, elapsedMs: 100 }), false);
  });
});

describe('swiping a preview away', () => {
  it('follows the finger and shows the side panel under it', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(touchEvent(100, 200, 0, swipe.targetEl));
    const move = touchEvent(250, 200, 10, swipe.targetEl);
    swipe.handlers.touchmove(move);
    assert.equal(move.isPrevented, true);
    assert.equal(swipe.panelEl.style.transform, 'translateX(150px)');
    assert.equal(swipe.mainEl.classList.contains('is-preview-swiping'), true);
  });

  it('holds the bar still over the moving page and fades its buttons', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(touchEvent(100, 200, 0, swipe.targetEl));
    swipe.handlers.touchmove(touchEvent(200, 200, 10, swipe.targetEl));
    assert.equal(swipe.barEl.style.transform, 'translateX(-100px)');
    assert.equal(swipe.bodyEl.style['--preview-swipe-fade'], '0.75');
  });

  it('never moves it left of where it sits', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(touchEvent(100, 200, 0, swipe.targetEl));
    swipe.handlers.touchmove(touchEvent(130, 200, 10, swipe.targetEl));
    swipe.handlers.touchmove(touchEvent(40, 200, 20, swipe.targetEl));
    assert.equal(swipe.panelEl.style.transform, 'translateX(0px)');
  });

  it('closes after a full slow swipe, once the slide is done', () => {
    const swipe = startSwipe();
    drag(swipe, { fromX: 50, path: [80, 200, 300] });
    assert.equal(swipe.panelEl.style.transform, 'translateX(400px)');
    assert.equal(swipe.barEl.style.transform, 'translateX(-400px)');
    assert.equal(swipe.bodyEl.style['--preview-swipe-fade'], '0');
    assert.deepEqual(swipe.calls, []);
    assert.equal(swipe.timers[0].ms, SETTLE_MS);
    swipe.runTimers();
    assert.deepEqual(swipe.calls, ['close']);
    assert.equal(swipe.panelEl.style.transform, undefined);
    assert.equal(swipe.barEl.style.transform, undefined);
    assert.equal(swipe.bodyEl.style['--preview-swipe-fade'], undefined);
    assert.equal(swipe.mainEl.classList.contains('is-preview-swiping'), false);
    assert.equal(swipe.mainEl.classList.contains('is-preview-settling'), false);
  });

  it('closes after a short fast flick', () => {
    const swipe = startSwipe();
    drag(swipe, { fromX: 100, path: [120, 140, 160], endMs: 40 });
    swipe.runTimers();
    assert.deepEqual(swipe.calls, ['close']);
  });

  it('springs back after a short slow swipe', () => {
    const swipe = startSwipe();
    drag(swipe, { fromX: 100, path: [130, 200] });
    assert.equal(swipe.panelEl.style.transform, 'translateX(0px)');
    assert.equal(swipe.bodyEl.style['--preview-swipe-fade'], '1');
    assert.equal(swipe.mainEl.classList.contains('is-preview-settling'), true);
    swipe.runTimers();
    assert.deepEqual(swipe.calls, []);
    assert.equal(swipe.panelEl.style.transform, undefined);
    assert.equal(swipe.mainEl.classList.contains('is-preview-swiping'), false);
  });

  it('springs back when the touch is cancelled', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(touchEvent(100, 200, 0, swipe.targetEl));
    swipe.handlers.touchmove(touchEvent(350, 200, 10, swipe.targetEl));
    swipe.handlers.touchcancel();
    swipe.runTimers();
    assert.deepEqual(swipe.calls, []);
  });

  it('leaves a mostly vertical drag to scroll the preview', () => {
    const swipe = startSwipe();
    const moves = drag(swipe, { fromX: 100, path: [105, 110, 115], dy: 40 });
    assert.equal(moves.some(move => move.isPrevented), false);
    assert.deepEqual(swipe.calls, []);
    assert.equal(swipe.mainEl.classList.contains('is-preview-swiping'), false);
  });

  it('leaves a drag left alone', () => {
    const swipe = startSwipe();
    const moves = drag(swipe, { fromX: 300, path: [280, 200, 100] });
    assert.equal(moves.some(move => move.isPrevented), false);
    assert.deepEqual(swipe.calls, []);
  });

  it('a slow wobble under the slop picks nothing', () => {
    const swipe = startSwipe();
    const moves = drag(swipe, { fromX: 100, path: [104, 107] });
    assert.equal(moves.some(move => move.isPrevented), false);
    assert.equal(swipe.timers.length, 0);
  });

  it('takes no swipe off a phone, or with no side panel under it', () => {
    for (const options of [{ isPhone: false }, { hasSidePanel: false }]) {
      const swipe = startSwipe(options);
      drag(swipe, { fromX: 50, path: [100, 300] });
      swipe.runTimers();
      assert.deepEqual(swipe.calls, [], JSON.stringify(options));
      assert.equal(swipe.window.PreviewSwipe.isActive(), false);
    }
  });

  it('takes no swipe with the sidebar open, during the tour, off the panel, or from a sideways row', () => {
    const cases = [{ isSidebarOpen: true }, { isTourOpen: true }, { isOnPanel: false },
      { canSwipeFrom: false }];
    for (const options of cases) {
      const swipe = startSwipe(options);
      drag(swipe, { fromX: 50, path: [100, 300] });
      swipe.runTimers();
      assert.deepEqual(swipe.calls, [], JSON.stringify(options));
    }
  });

  it('is active for a preview over the side panel on a phone', () => {
    assert.equal(startSwipe().window.PreviewSwipe.isActive(), true);
  });
});

// The versions list on a phone: the side panel, with no preview over it.
const ON_SIDE_PANEL = { isPreviewOpen: false, isOnPanel: false, isOnSidePanel: true };

describe('swiping the side panel away', () => {
  it('slides the side panel, not the page, and shows the page under it', () => {
    const swipe = startSwipe(ON_SIDE_PANEL);
    swipe.handlers.touchstart(touchEvent(100, 200, 0, swipe.targetEl));
    const move = touchEvent(200, 200, 10, swipe.targetEl);
    swipe.handlers.touchmove(move);
    assert.equal(move.isPrevented, true);
    assert.equal(swipe.sidePanelEl.style.transform, 'translateX(100px)');
    assert.equal(swipe.panelEl.style.transform, undefined);
    assert.equal(swipe.barEl.style.transform, undefined);
    assert.equal(swipe.bodyEl.style['--preview-swipe-fade'], '0.75');
    assert.equal(swipe.mainEl.classList.contains('is-side-panel-swiping'), true);
    assert.equal(swipe.mainEl.classList.contains('is-preview-swiping'), false);
  });

  it('closes the side panel after a full slow swipe, as the phone\'s Back does', () => {
    const swipe = startSwipe(ON_SIDE_PANEL);
    drag(swipe, { fromX: 50, path: [80, 200, 300] });
    assert.equal(swipe.sidePanelEl.style.transform, 'translateX(400px)');
    assert.deepEqual(swipe.calls, []);
    assert.equal(swipe.mainEl.classList.contains('is-side-panel-settling'), true);
    swipe.runTimers();
    assert.deepEqual(swipe.calls, ['close-side-panel']);
    assert.equal(swipe.sidePanelEl.style.transform, undefined);
    assert.equal(swipe.bodyEl.style['--preview-swipe-fade'], undefined);
    assert.equal(swipe.mainEl.classList.contains('is-side-panel-swiping'), false);
    assert.equal(swipe.mainEl.classList.contains('is-side-panel-settling'), false);
  });

  it('closes it after a short fast flick, from the left edge too', () => {
    for (const fromX of [100, 2]) {
      const swipe = startSwipe(ON_SIDE_PANEL);
      drag(swipe, { fromX, path: [fromX + 20, fromX + 40, fromX + 60], endMs: 40 });
      swipe.runTimers();
      assert.deepEqual(swipe.calls, ['close-side-panel'], `from ${fromX}`);
    }
  });

  it('springs back after a short slow swipe, or a cancelled one', () => {
    const swipe = startSwipe(ON_SIDE_PANEL);
    drag(swipe, { fromX: 100, path: [130, 200] });
    assert.equal(swipe.sidePanelEl.style.transform, 'translateX(0px)');
    swipe.runTimers();
    assert.deepEqual(swipe.calls, []);
    assert.equal(swipe.sidePanelEl.style.transform, undefined);
    const cancelled = startSwipe(ON_SIDE_PANEL);
    cancelled.handlers.touchstart(touchEvent(100, 200, 0, cancelled.targetEl));
    cancelled.handlers.touchmove(touchEvent(350, 200, 10, cancelled.targetEl));
    cancelled.handlers.touchcancel();
    cancelled.runTimers();
    assert.deepEqual(cancelled.calls, []);
  });

  it('leaves an up-and-down drag to scroll the list, and a drag left alone', () => {
    for (const gesture of [{ fromX: 100, path: [105, 110, 115], dy: 40 }, { fromX: 300, path: [280, 200, 100] }]) {
      const swipe = startSwipe(ON_SIDE_PANEL);
      const moves = drag(swipe, gesture);
      swipe.runTimers();
      assert.equal(moves.some(move => move.isPrevented), false);
      assert.deepEqual(swipe.calls, []);
    }
  });

  it('takes no swipe off the side panel, from a sideways row, or with the sidebar open', () => {
    const cases = [{ isOnSidePanel: false }, { canSwipeFrom: false }, { isSidebarOpen: true }];
    for (const options of cases) {
      const swipe = startSwipe({ ...ON_SIDE_PANEL, ...options });
      drag(swipe, { fromX: 50, path: [100, 300] });
      swipe.runTimers();
      assert.deepEqual(swipe.calls, [], JSON.stringify(options));
    }
  });

  it('is active for the side panel on a phone, so the sidebar and tabs stand down', () => {
    assert.equal(startSwipe(ON_SIDE_PANEL).window.PreviewSwipe.isActive(), true);
    assert.equal(startSwipe({ ...ON_SIDE_PANEL, isPhone: false }).window.PreviewSwipe.isActive(), false);
    assert.equal(startSwipe({ ...ON_SIDE_PANEL, hasSidePanel: false }).window.PreviewSwipe.isActive(), false);
  });

  it('with a preview over the side panel, the preview goes, not the side panel', () => {
    const swipe = startSwipe({ isOnSidePanel: true });
    drag(swipe, { fromX: 50, path: [80, 200, 300] });
    swipe.runTimers();
    assert.deepEqual(swipe.calls, ['close']);
    assert.equal(swipe.window.SidePanel.isOpen(), true);
  });
});

describe('grabbing it again while it settles', () => {
  it('keeps the new drag going when the last one\'s settle ends under it', () => {
    const swipe = startSwipe(ON_SIDE_PANEL);
    drag(swipe, { fromX: 100, path: [130, 200] });
    assert.equal(swipe.timers.length, 1);
    swipe.handlers.touchstart(touchEvent(150, 200, 2000, swipe.targetEl));
    swipe.handlers.touchmove(touchEvent(250, 200, 2010, swipe.targetEl));
    swipe.runTimers();
    assert.equal(swipe.mainEl.classList.contains('is-side-panel-swiping'), true);
    assert.equal(swipe.sidePanelEl.style.transform, 'translateX(100px)');
    swipe.handlers.touchend({ timeStamp: 3000 });
    swipe.runTimers();
    assert.deepEqual(swipe.calls, []);
    assert.equal(swipe.mainEl.classList.contains('is-side-panel-swiping'), false);
  });

  it('a closing slide caught mid-way does not close under the finger', () => {
    const swipe = startSwipe(ON_SIDE_PANEL);
    drag(swipe, { fromX: 50, path: [80, 200, 300] });
    swipe.handlers.touchstart(touchEvent(300, 200, 2000, swipe.targetEl));
    swipe.handlers.touchmove(touchEvent(320, 200, 2010, swipe.targetEl));
    swipe.runTimers();
    assert.deepEqual(swipe.calls, []);
    assert.equal(swipe.mainEl.classList.contains('is-side-panel-swiping'), true);
  });

  it('a tap while it slides off lets it close', () => {
    const swipe = startSwipe(ON_SIDE_PANEL);
    drag(swipe, { fromX: 50, path: [80, 200, 300] });
    swipe.handlers.touchstart(touchEvent(300, 200, 2000, swipe.targetEl));
    swipe.handlers.touchend({ timeStamp: 2050 });
    swipe.runTimers();
    assert.deepEqual(swipe.calls, ['close-side-panel']);
  });
});
