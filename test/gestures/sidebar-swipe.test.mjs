// sidebar-swipe.js: a drag right from the left edge, or from anywhere on the
// phone's lyrics (not the rhymes), pulls the sliding sidebar out,
// and a drag left on it pushes it back. Let go, a flick goes the way it was
// thrown; slowly, it leaves the end it started at only 60% of the way over.
// It springs there, starting at the finger's speed.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';

const SOURCE = readFileSync(new URL('../../sidebar-swipe.js', import.meta.url), 'utf8');
// spring.js runs first, as in index.html: the sidebar's spring is shared.
const SPRING_SOURCE = readFileSync(new URL('../../spring.js', import.meta.url), 'utf8');
const SWIPE_SOURCE = readFileSync(new URL('../../swipe.js', import.meta.url), 'utf8');
const SIDEBAR_WIDTH = 300;
const SLOW_MS = 1000;
const FRAME_MS = 1000 / 60;
const FIXTURE_DIR = new URL('../fixtures/sidebar-swipes/', import.meta.url);

class FakeClassList {
  constructor() {
    this.names = new Set();
  }

  add(name) {
    this.names.add(name);
  }

  remove(name) {
    this.names.delete(name);
  }

  contains(name) {
    return this.names.has(name);
  }
}

class FakeStyle {
  removeProperty(name) {
    delete this[name];
  }
}

function makeElement(width = 0) {
  const element = { style: new FakeStyle(), classList: new FakeClassList(), offsetWidth: width };
  element.children = [];
  element.contains = node => node === element || element.children.includes(node);
  return element;
}

// Element.animate as the browser has it, enough to see what the compositor
// was given: its keyframes, its length, how far along it is, and its end.
function giveCompositor(element, clock) {
  element.slides = [];
  element.animate = (keyframes, timing) => {
    let resolveFinished;
    const slide = {
      keyframes, timing, startedAt: clock.now, isCancelled: false,
      finished: new Promise(resolve => {
        resolveFinished = resolve;
      }),
      get currentTime() {
        return Math.min(timing.duration, clock.now - this.startedAt);
      },
      cancel() {
        this.isCancelled = true;
      },
      end() {
        resolveFinished(slide);
        return slide.finished;
      },
    };
    element.slides.push(slide);
    return slide;
  };
}

// options: { isOpen, isDocked, isTourOpen, isHubShowing, tab, canSwipeFrom, isPreviewSwiping,
// width, isMotionReduced, hasCompositor }. With no tab, tab-swipe.js isn't loaded.
// Without hasCompositor there is no Element.animate, so the spring runs on frames.
function startSwipe(options = {}) {
  const {
    isOpen = false, isDocked = false, isTourOpen = false, isHubShowing = false, tab = null,
    canSwipeFrom = true, isPreviewSwiping = false, width = SIDEBAR_WIDTH, isMotionReduced = false,
    hasCompositor = false, isTabMoving = false,
  } = options;
  const sidebarEl = makeElement(width);
  const rowEl = makeElement();
  sidebarEl.children.push(rowEl);
  const scrimEl = makeElement();
  const pageEl = makeElement();
  const handlers = {};
  const calls = [];
  const state = { isOpen };
  const window = {
    Sidebar: {
      isOpen: () => state.isOpen,
      isDocked: () => isDocked,
      show: () => {
        calls.push('show');
        state.isOpen = true;
      },
      hide: () => {
        calls.push('hide');
        state.isOpen = false;
      },
    },
    isCoachTourOpen: () => isTourOpen,
    isHubShowing: () => isHubShowing,
    PreviewSwipe: { isActive: () => isPreviewSwiping },
  };
  if (tab) {
    window.TabSwipe = { currentTab: () => tab, canSwipeFrom: () => canSwipeFrom, isMoving: () => isTabMoving };
  }
  const document = {
    body: { classList: new FakeClassList() },
    getElementById: id => ({ sidebar: sidebarEl, 'sidebar-scrim': scrimEl })[id],
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
  };
  // One clock for events, performance.now() and the frames, as in a browser.
  const clock = { now: 0, frames: [] };
  if (hasCompositor) {
    giveCompositor(sidebarEl, clock);
    giveCompositor(scrimEl, clock);
  }
  const requestAnimationFrame = callback => {
    clock.frames.push(callback);
    return clock.frames.length;
  };
  const cancelAnimationFrame = id => {
    clock.frames[id - 1] = null;
  };
  // Each time the page works out the sidebar's style, the inline transform it
  // saw: Safari starts a CSS slide from the last one.
  const workedOut = [];
  const getComputedStyle = element => {
    if (element === sidebarEl) workedOut.push(sidebarEl.style.transform);
    return {};
  };
  const context = vm.createContext({
    window, document, requestAnimationFrame, cancelAnimationFrame, getComputedStyle,
    performance: { now: () => clock.now },
    readMotionNumber: motionGlobals.readMotionNumber,
    isMotionReduced: () => isMotionReduced,
  });
  vm.runInContext(SPRING_SOURCE, context);
  vm.runInContext(SWIPE_SOURCE, context);
  vm.runInContext(SOURCE, context);
  return { window, document, handlers, calls, sidebarEl, rowEl, scrimEl, pageEl, clock, state, workedOut };
}

// Runs one frame at the clock's next tick and returns how many were waiting.
function runFrame(swipe) {
  const waiting = swipe.clock.frames;
  swipe.clock.frames = [];
  swipe.clock.now += FRAME_MS;
  for (const callback of waiting) if (callback) callback(swipe.clock.now);
  return waiting.filter(Boolean).length;
}

// Runs frames until nothing is moving, and returns each frame's offset.
function runToRest(swipe, maxFrames = 600) {
  const offsets = [];
  for (let i = 0; i < maxFrames && runFrame(swipe) > 0; i++) offsets.push(offsetOf(swipe));
  return offsets;
}

function offsetOf(swipe) {
  const match = /translateX\((-?[\d.]+)px\)/.exec(swipe.sidebarEl.style.transform || '');
  return match ? Number(match[1]) : null;
}

function touchEvent(x, y, timeStamp, target) {
  let isPrevented = false;
  return {
    touches: [{ clientX: x, clientY: y }],
    changedTouches: [{ clientX: x, clientY: y }],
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

function at(swipe, timeStamp, event) {
  swipe.clock.now = timeStamp;
  return event;
}

// Drags from (fromX, y) through each x in path, 10ms apart, lets go at endMs
// where the last move was, and runs the settle to its end.
function drag(swipe, { fromX, path, target, endMs = SLOW_MS, y = 200, dy = 0 }) {
  swipe.handlers.touchstart(at(swipe, 0, touchEvent(fromX, y, 0, target)));
  const moves = path.map((x, index) => {
    const time = (index + 1) * 10;
    const move = touchEvent(x, y + dy * (index + 1), time, target);
    swipe.handlers.touchmove(at(swipe, time, move));
    return move;
  });
  const lastX = path.length ? path.at(-1) : fromX;
  swipe.handlers.touchend(at(swipe, endMs, touchEvent(lastX, y, endMs, target)));
  runToRest(swipe);
  return moves;
}

// Plays a recorded swipe (test/fixtures/sidebar-swipes) through the handlers.
function replay(swipe, fixture, { target, settle = true } = {}) {
  const y = fixture.y ?? 400;
  swipe.handlers.touchstart(at(swipe, 0, touchEvent(fixture.startX, y, 0, target)));
  for (const move of fixture.moves) {
    swipe.handlers.touchmove(at(swipe, move.t, touchEvent(move.x, y, move.t, target)));
  }
  swipe.handlers.touchend(at(swipe, fixture.end.t, touchEvent(fixture.end.x, y, fixture.end.t, target)));
  if (settle) runToRest(swipe);
}

function loadFixtures() {
  return readdirSync(FIXTURE_DIR).filter(name => name.endsWith('.json')).sort()
    .map(name => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8')));
}

const api = () => startSwipe().window.SidebarSwipe;
// The spring's own math is spring.js's; the sidebar springs on it.
const springApi = () => startSwipe().window.Spring;

// Samples every frame from t=0 at a steady speed, as [{ x, t }].
function steady({ fromX = 0, speed, fromMs = 0, toMs }) {
  const samples = [];
  for (let t = fromMs; t <= toMs + 0.01; t += FRAME_MS) samples.push({ x: fromX + speed * (t - fromMs), t });
  return samples;
}

describe('releaseVelocity', () => {
  it('reads the speed of the last 100ms, not the whole drag', () => {
    const slow = steady({ speed: 0.05, toMs: 500 });
    const flick = steady({ fromX: slow.at(-1).x, speed: 1.5, fromMs: 500, toMs: 600 });
    const velocity = springApi().releaseVelocity([...slow, ...flick], 600);
    assert.ok(velocity > 1.2, `velocity ${velocity}`);
  });

  it('is zero when the finger stopped before letting go', () => {
    const fast = steady({ speed: 1.5, toMs: 100 });
    const velocity = springApi().releaseVelocity([...fast, { x: fast.at(-1).x, t: 300 }], 300);
    assert.equal(velocity, 0);
  });

  it('is negative for a drag left', () => {
    assert.ok(springApi().releaseVelocity(steady({ speed: -0.8, toMs: 200 }), 200) < -0.7);
  });
});

describe('isOpenAfterRelease', () => {
  const settle = (offset, velocity = 0, wasOpen = null) => api().isOpenAfterRelease(
    { offset, velocity, width: SIDEBAR_WIDTH, wasOpen },
  );

  it('at rest, settles to the nearer end', () => {
    assert.equal(settle(-140), true);
    assert.equal(settle(-160), false);
  });

  it('thrown, goes the way it was thrown from anywhere', () => {
    assert.equal(settle(-280, 0.6), true);
    assert.equal(settle(-20, -0.6), false);
    assert.equal(settle(-20, 0.6), true);
  });

  it('let go slowly, leaves the end it started at only 60% of the way over', () => {
    // 300 wide: from shut it must be 180 out, from open 180 in.
    assert.equal(settle(-125, 0, false), false, 'a 175px pull from shut stays shut');
    assert.equal(settle(-115, 0, false), true);
    assert.equal(settle(-175, 0, true), true, 'a 175px push from open stays open');
    assert.equal(settle(-185, 0, true), false);
  });

  it('let go while still drifting slowly, settles at the nearer end', () => {
    // A hand easing off on the owner's iPhone drifted at up to 0.21 px/ms.
    assert.equal(settle(-200, 0.3), false);
    assert.equal(settle(-100, -0.3), true);
  });
});

describe('springAt', () => {
  it('starts at the release speed, so the hand-off has no jump', () => {
    const { springAt } = springApi();
    const first = springAt({ from: -150, to: 0, velocity: 0.9, elapsedMs: 0 });
    assert.equal(first.offset, -150);
    assert.equal(first.velocity, 0.9);
    const soon = springAt({ from: -150, to: 0, velocity: 0.9, elapsedMs: 1 });
    assert.ok(Math.abs(soon.velocity - 0.9) < 0.05, `velocity ${soon.velocity}`);
  });

  it('comes to rest at its target without passing it from a standstill', () => {
    const { springAt } = springApi();
    let peak = -Infinity;
    for (let t = 0; t <= 1000; t += FRAME_MS) peak = Math.max(peak, springAt({ from: -200, to: 0, velocity: 0, elapsedMs: t }).offset);
    assert.ok(peak <= 0);
    assert.ok(Math.abs(springAt({ from: -200, to: 0, velocity: 0, elapsedMs: 1000 }).offset) < 0.5);
  });
});

describe('rubberBand', () => {
  it('gives less the further it is pulled, from nothing at the edge', () => {
    const { rubberBand } = springApi();
    assert.equal(rubberBand(0, SIDEBAR_WIDTH), 0);
    const pulls = [20, 60, 120].map(over => rubberBand(over, SIDEBAR_WIDTH));
    assert.ok(pulls[0] < 20 && pulls[1] < 60 / 2 && pulls[2] < 120 / 2);
    assert.ok(pulls[0] < pulls[1] && pulls[1] < pulls[2]);
  });
});

describe('swiping the sidebar', () => {
  it('opens from a drag that starts at the left edge, following the finger', () => {
    const swipe = startSwipe();
    const moves = drag(swipe, { fromX: 5, path: [30, 120, 250], target: swipe.pageEl });
    assert.equal(moves.at(-1).isPrevented, true);
    assert.deepEqual(swipe.calls, ['show']);
    assert.equal(swipe.sidebarEl.style.transform, undefined);
    assert.equal(swipe.document.body.classList.contains('sidebar-dragging'), false);
  });

  it('does not jump when the drag begins, then moves with the finger', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(25, 200, 10, swipe.pageEl)));
    assert.equal(offsetOf(swipe), -SIDEBAR_WIDTH);
    swipe.handlers.touchmove(at(swipe, 20, touchEvent(125, 200, 20, swipe.pageEl)));
    assert.equal(offsetOf(swipe), -SIDEBAR_WIDTH + 100);
    assert.equal(swipe.document.body.classList.contains('sidebar-dragging'), true);
  });

  it('dims the page as far as the sidebar is out', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(25, 200, 10, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 20, touchEvent(175, 200, 20, swipe.pageEl)));
    assert.equal(swipe.scrimEl.style.opacity, '0.5');
  });

  it('stretches past fully open, and the page stays fully dimmed', () => {
    const swipe = startSwipe({ isOpen: true });
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(200, 200, 0, swipe.rowEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(215, 200, 10, swipe.rowEl)));
    swipe.handlers.touchmove(at(swipe, 20, touchEvent(315, 200, 20, swipe.rowEl)));
    const stretch = offsetOf(swipe);
    assert.ok(stretch > 0 && stretch < 50, `stretch ${stretch}`);
    assert.equal(swipe.scrimEl.style.opacity, '1');
  });

  it('springs back from a stretch to fully open', () => {
    const swipe = startSwipe({ isOpen: true });
    drag(swipe, { fromX: 200, path: [215, 280, 315], target: swipe.rowEl, endMs: 400 });
    assert.deepEqual(swipe.calls, ['show']);
  });

  it('settles in frames that carry on at the finger\'s speed', () => {
    const swipe = startSwipe();
    const path = [];
    for (let x = 25; x <= 145; x += 15) path.push(x);
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    path.forEach((x, index) => swipe.handlers.touchmove(at(swipe, (index + 1) * FRAME_MS, touchEvent(x, 200, (index + 1) * FRAME_MS, swipe.pageEl))));
    const releaseMs = path.length * FRAME_MS;
    const releaseOffset = offsetOf(swipe);
    swipe.handlers.touchend(at(swipe, releaseMs, touchEvent(path.at(-1), 200, releaseMs, swipe.pageEl)));
    assert.deepEqual(swipe.calls, [], 'nothing switches until the spring has run');
    runFrame(swipe);
    const firstStep = offsetOf(swipe) - releaseOffset;
    // The spring starts at the finger's 15 a frame, and its own pull adds to
    // that over the frame, as the spring's curve says it should.
    const velocity = 15 / FRAME_MS;
    const expected = swipe.window.Spring.springAt({
      from: releaseOffset, to: 0, velocity, elapsedMs: FRAME_MS,
    }).offset - releaseOffset;
    assert.ok(Math.abs(firstStep - expected) < 1, `first step ${firstStep} vs ${expected}`);
    assert.ok(firstStep > 11, `first step ${firstStep}`);
    runToRest(swipe);
    assert.deepEqual(swipe.calls, ['show']);
    assert.equal(swipe.sidebarEl.style.transform, undefined);
  });

  it('picks the sidebar up where it is when grabbed while still moving', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(25, 200, 10, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 100, touchEvent(205, 200, 100, swipe.pageEl)));
    swipe.handlers.touchend(at(swipe, 100, touchEvent(205, 200, 100, swipe.pageEl)));
    runFrame(swipe);
    runFrame(swipe);
    const where = offsetOf(swipe);
    assert.ok(where > -120 && where < 0, `moving at ${where}`);
    swipe.handlers.touchstart(at(swipe, swipe.clock.now, touchEvent(150, 200, swipe.clock.now, swipe.rowEl)));
    assert.equal(runFrame(swipe), 0, 'the grab stops the spring');
    assert.equal(offsetOf(swipe), where);
    const t = swipe.clock.now;
    swipe.handlers.touchmove(at(swipe, t + 10, touchEvent(135, 200, t + 10, swipe.rowEl)));
    swipe.handlers.touchmove(at(swipe, t + 20, touchEvent(125, 200, t + 20, swipe.rowEl)));
    assert.equal(offsetOf(swipe), where - 10);
    assert.deepEqual(swipe.calls, []);
  });

  it('a tap that grabs the moving sidebar lets it settle from there', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(25, 200, 10, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 100, touchEvent(205, 200, 100, swipe.pageEl)));
    swipe.handlers.touchend(at(swipe, 100, touchEvent(205, 200, 100, swipe.pageEl)));
    runFrame(swipe);
    const t = swipe.clock.now;
    swipe.handlers.touchstart(at(swipe, t, touchEvent(150, 200, t, swipe.rowEl)));
    swipe.handlers.touchend(at(swipe, t + 50, touchEvent(150, 200, t + 50, swipe.rowEl)));
    runToRest(swipe);
    assert.deepEqual(swipe.calls, ['show']);
  });

  it('before the page may animate, a tap while it springs is sidebar.js\'s to finish', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(25, 200, 10, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 100, touchEvent(205, 200, 100, swipe.pageEl)));
    swipe.handlers.touchend(at(swipe, 100, touchEvent(205, 200, 100, swipe.pageEl)));
    runFrame(swipe);
    swipe.window.Sidebar.hide();
    swipe.handlers['sidebar-change']();
    assert.equal(runFrame(swipe), 0, 'the spring stops');
    assert.equal(swipe.sidebarEl.style.transform, undefined);
    assert.equal(swipe.document.body.classList.contains('sidebar-dragging'), false);
    assert.deepEqual(swipe.calls, ['hide']);
  });

  it('a cancelled touch springs back to where it started', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(25, 200, 10, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 100, touchEvent(225, 200, 100, swipe.pageEl)));
    swipe.handlers.touchcancel(at(swipe, 110, {}));
    runToRest(swipe);
    assert.deepEqual(swipe.calls, ['hide']);
  });

  it('with Reduce Motion, never stretches or overshoots', () => {
    const swipe = startSwipe({ isOpen: true, isMotionReduced: true });
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(200, 200, 0, swipe.rowEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(215, 200, 10, swipe.rowEl)));
    swipe.handlers.touchmove(at(swipe, 20, touchEvent(315, 200, 20, swipe.rowEl)));
    assert.equal(offsetOf(swipe), 0);
    const fling = startSwipe({ isMotionReduced: true });
    fling.handlers.touchstart(at(fling, 0, touchEvent(5, 200, 0, fling.pageEl)));
    for (let i = 1; i <= 8; i++) fling.handlers.touchmove(at(fling, i * FRAME_MS, touchEvent(5 + i * 40, 200, i * FRAME_MS, fling.pageEl)));
    fling.handlers.touchend(at(fling, 8 * FRAME_MS, touchEvent(325, 200, 8 * FRAME_MS, fling.pageEl)));
    assert.ok(runToRest(fling).every(offset => offset <= 0));
  });

  it('ignores a drag that starts away from the edge', () => {
    const swipe = startSwipe();
    const moves = drag(swipe, { fromX: 100, path: [150, 250, 350], target: swipe.pageEl });
    assert.equal(moves.some(move => move.isPrevented), false);
    assert.deepEqual(swipe.calls, []);
  });

  it('leaves a mostly vertical drag to scroll the page', () => {
    const swipe = startSwipe();
    const moves = drag(swipe, { fromX: 5, path: [10, 15, 20], dy: 40, target: swipe.pageEl });
    assert.equal(moves.some(move => move.isPrevented), false);
    assert.deepEqual(swipe.calls, []);
  });

  it('closes from a drag left on the open sidebar', () => {
    const swipe = startSwipe({ isOpen: true });
    drag(swipe, { fromX: 250, path: [200, 100, 20], target: swipe.rowEl });
    assert.deepEqual(swipe.calls, ['hide']);
  });

  it('closes from a drag left on the scrim', () => {
    const swipe = startSwipe({ isOpen: true });
    drag(swipe, { fromX: 350, path: [300, 200, 110], target: swipe.scrimEl });
    assert.deepEqual(swipe.calls, ['hide']);
  });

  it('heading shut, lets the scrim\'s touches through to the page', () => {
    const swipe = startSwipe({ isOpen: true });
    const target = swipe.scrimEl;
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(350, 200, 0, target)));
    [300, 200, 150].forEach((x, index) => {
      const time = (index + 1) * 10;
      swipe.handlers.touchmove(at(swipe, time, touchEvent(x, 200, time, target)));
    });
    swipe.handlers.touchend(at(swipe, 40, touchEvent(150, 200, 40, target)));
    runFrame(swipe);
    assert.equal(swipe.window.SidebarSwipe.isShutting(), true);
    assert.equal(swipe.scrimEl.style.pointerEvents, 'none');
    // A touch that still lands on the scrim isn't caught: the sidebar goes on.
    swipe.handlers.touchstart(at(swipe, 60, touchEvent(350, 200, 60, target)));
    assert.equal(swipe.window.SidebarSwipe.isShutting(), true);
    runToRest(swipe);
    assert.deepEqual(swipe.calls, ['hide']);
    assert.equal(swipe.scrimEl.style.pointerEvents, '');
  });

  it('heading open, the scrim still catches, so the sidebar can be grabbed', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    [40, 120, 200].forEach((x, index) => {
      const time = (index + 1) * 10;
      swipe.handlers.touchmove(at(swipe, time, touchEvent(x, 200, time, swipe.pageEl)));
    });
    swipe.handlers.touchend(at(swipe, 40, touchEvent(200, 200, 40, swipe.pageEl)));
    assert.equal(swipe.window.SidebarSwipe.isShutting(), false);
    assert.equal(swipe.scrimEl.style.pointerEvents, 'auto');
  });

  it('stays open after a short drag left', () => {
    const swipe = startSwipe({ isOpen: true });
    drag(swipe, { fromX: 250, path: [230, 210], target: swipe.rowEl });
    assert.deepEqual(swipe.calls, ['show']);
  });

  it('takes no swipes while docked, during the tour, on the start screen, or over a preview', () => {
    const cases = [{ isDocked: true }, { isTourOpen: true }, { isHubShowing: true },
      { isPreviewSwiping: true, tab: 'lyrics' }];
    for (const options of cases) {
      const swipe = startSwipe(options);
      drag(swipe, { fromX: 5, path: [100, 200], target: swipe.pageEl });
      assert.deepEqual(swipe.calls, []);
    }
  });

  it('leaves a drag right to the tabs while the rhymes still slide, before the tab switches', () => {
    const swipe = startSwipe({ tab: 'lyrics', isTabMoving: true });
    drag(swipe, { fromX: 60, path: [80, 200, 330], target: swipe.pageEl });
    assert.deepEqual(swipe.calls, []);
  });

  it('opens from a drag right anywhere on Lyrics', () => {
    const swipe = startSwipe({ tab: 'lyrics' });
    const moves = drag(swipe, { fromX: 150, path: [170, 250, 350], target: swipe.pageEl });
    assert.equal(moves.at(-1).isPrevented, true);
    assert.deepEqual(swipe.calls, ['show']);
  });

  it('leaves a drag left on Lyrics to the tabs', () => {
    const swipe = startSwipe({ tab: 'lyrics' });
    const moves = drag(swipe, { fromX: 300, path: [280, 200, 100], target: swipe.pageEl });
    assert.equal(moves.some(move => move.isPrevented), false);
    assert.deepEqual(swipe.calls, []);
  });

  it('waits while the rhymes show, even at the left edge, which goes back to the lyrics', () => {
    const swipe = startSwipe({ tab: 'rhymes' });
    const moves = drag(swipe, { fromX: 5, path: [30, 100, 200], target: swipe.pageEl });
    assert.equal(moves.some(move => move.isPrevented), false);
    assert.deepEqual(swipe.calls, []);
  });

  it('opens off the edge only on Lyrics, and not where a row keeps its drag', () => {
    for (const options of [{ tab: 'rhymes' }, { tab: 'lyrics', canSwipeFrom: false }]) {
      const swipe = startSwipe(options);
      const moves = drag(swipe, { fromX: 150, path: [170, 250, 350], target: swipe.pageEl });
      assert.equal(moves.some(move => move.isPrevented), false);
      assert.deepEqual(swipe.calls, []);
    }
  });
});

function translateOf(keyframe) {
  return Number(/translateX\((-?[\d.e-]+)px\)/.exec(keyframe.transform)[1]);
}

// The 2026-12-12 recording of a fast swipe from the middle: the spring was run
// by script one frame at a time, a few frames of other work on the page held
// it still, and it jumped to catch up. Handed to the compositor, it can't.
describe('the released spring on the compositor', () => {
  const VIDEO = loadFixtures().find(fixture => fixture.source === 'iphone-video');

  function releaseVideoSwipe() {
    const swipe = startSwipe({ width: VIDEO.width, tab: 'lyrics', hasCompositor: true });
    replay(swipe, VIDEO, { target: swipe.pageEl, settle: false });
    return swipe;
  }

  it('needs no frames from the page once let go', () => {
    const swipe = releaseVideoSwipe();
    assert.equal(swipe.clock.frames.filter(Boolean).length, 0);
    assert.equal(swipe.sidebarEl.slides.length, 1);
    assert.equal(swipe.scrimEl.slides.length, 1);
    assert.deepEqual(swipe.calls, [], 'nothing switches until the spring has run');
  });

  it('starts where the finger let go, at its speed, and ends fully open', () => {
    const swipe = releaseVideoSwipe();
    const { keyframes, timing } = swipe.sidebarEl.slides[0];
    const shown = keyframes.map(translateOf);
    const releaseOffset = VIDEO.end.x - (VIDEO.moves[0].x) - VIDEO.width;
    assert.ok(Math.abs(shown[0] - releaseOffset) < 0.01, `first ${shown[0]} vs ${releaseOffset}`);
    assert.equal(shown.at(-1), 0);
    // No easing: the default runs straight between the spring's own keyframes.
    assert.equal(timing.easing, undefined);
    const stepMs = timing.duration / (shown.length - 1);
    const fingerSpeed = swipe.window.Spring.releaseVelocity(
      [...VIDEO.moves, VIDEO.end], VIDEO.end.t,
    );
    const firstSpeed = (shown[1] - shown[0]) / stepMs;
    assert.ok(Math.abs(firstSpeed - fingerSpeed) / fingerSpeed < 0.05, `first ${firstSpeed} vs finger ${fingerSpeed}`);
  });

  it('never stalls or steps back on the way, and speeds up at most once', () => {
    const swipe = releaseVideoSwipe();
    const shown = swipe.sidebarEl.slides[0].keyframes.map(translateOf);
    const steps = shown.slice(1).map((x, i) => x - shown[i]);
    // Critically damped from below its target: always forward until it rests.
    for (const step of steps) assert.ok(step >= 0, `step ${step}`);
    // Let go slower than the spring pulls, it speeds up a little first (iPhone
    // Mail does too), then only slows: one peak, no second surge. The last
    // step lands it on its target from under a pixel away.
    const moving = steps.slice(0, -1);
    const peak = moving.indexOf(Math.max(...moving));
    for (let i = 1; i <= peak; i++) assert.ok(moving[i] >= moving[i - 1] - 1e-9, `rising step ${i}`);
    for (let i = peak + 1; i < moving.length; i++) assert.ok(moving[i] <= moving[i - 1] + 1e-9, `step ${i}`);
    assert.ok(steps.at(-1) < 1, `last step ${steps.at(-1)}`);
  });

  it('dims the page in step with the sidebar', () => {
    const swipe = releaseVideoSwipe();
    const shown = swipe.sidebarEl.slides[0].keyframes.map(translateOf);
    const opacities = swipe.scrimEl.slides[0].keyframes.map(frame => Number(frame.opacity));
    assert.equal(opacities.length, shown.length);
    shown.forEach((x, i) => assert.ok(Math.abs(opacities[i] - (1 + x / VIDEO.width)) < 1e-9));
  });

  // Safari starts sidebar.js's slide from the page's own style, not from
  // where the compositor had it. Left at the release spot, the sidebar
  // snapped back there as the spring ended and slid in a second time
  // (2026-12-13 recording, every swipe).
  it('keeps its own style at the end underneath, so nothing snaps back when it ends', () => {
    const swipe = releaseVideoSwipe();
    assert.equal(swipe.sidebarEl.style.transform, 'translateX(0px)');
    assert.equal(swipe.scrimEl.style.opacity, '1');
  });

  it('at its end tells sidebar.js and leaves no styles behind', async () => {
    const swipe = releaseVideoSwipe();
    await swipe.sidebarEl.slides[0].end();
    assert.deepEqual(swipe.calls, ['show']);
    assert.equal(swipe.sidebarEl.style.transform, undefined);
    assert.equal(swipe.scrimEl.style.opacity, undefined);
    assert.equal(swipe.document.body.classList.contains('sidebar-dragging'), false);
    assert.ok(swipe.sidebarEl.slides[0].isCancelled && swipe.scrimEl.slides[0].isCancelled);
  });

  it('grabbed while it moves, stops right where the compositor had it', () => {
    const swipe = releaseVideoSwipe();
    const spring = swipe.sidebarEl.slides[0];
    swipe.clock.now += 60;
    const expected = swipe.window.Spring.springAt({
      from: translateOf(spring.keyframes[0]), to: 0, velocity: (translateOf(spring.keyframes[1]) - translateOf(spring.keyframes[0])) / (spring.timing.duration / (spring.keyframes.length - 1)),
      elapsedMs: 60,
    }).offset;
    swipe.handlers.touchstart(at(swipe, swipe.clock.now, touchEvent(100, 400, swipe.clock.now, swipe.sidebarEl)));
    assert.ok(spring.isCancelled);
    assert.ok(Math.abs(offsetOf(swipe) - expected) < 1, `held at ${offsetOf(swipe)} vs ${expected}`);
  });

  it('before the page may animate, a tap while it springs hands it to sidebar.js from where it is', () => {
    const swipe = releaseVideoSwipe();
    const spring = swipe.sidebarEl.slides[0];
    swipe.clock.now += 60;
    const spot = swipe.window.Spring.springAt({
      from: translateOf(spring.keyframes[0]), to: 0,
      velocity: (translateOf(spring.keyframes[1]) - translateOf(spring.keyframes[0])) / (spring.timing.duration / (spring.keyframes.length - 1)),
      elapsedMs: 60,
    }).offset;
    swipe.handlers['sidebar-change']();
    assert.ok(spring.isCancelled);
    // Worked out at the spot it had reached, so Safari's slide starts there
    // and not from the spring's end, which its own style holds underneath.
    const last = Number(/translateX\((-?[\d.e-]+)px\)/.exec(swipe.workedOut.at(-1))[1]);
    assert.ok(Math.abs(last - spot) < 1, `worked out at ${last} vs ${spot}`);
    assert.equal(swipe.sidebarEl.style.transform, undefined);
    assert.equal(swipe.document.body.classList.contains('sidebar-dragging'), false);
  });
});

// Each recorded swipe names the result its swiper meant. Opening swipes start
// at the left edge; closing ones on the sidebar.
describe('recorded swipes', () => {
  for (const fixture of loadFixtures()) {
    it(`${fixture.source} ${fixture.name} ends ${fixture.expectOpen ? 'open' : 'shut'}`, () => {
      // On Lyrics, so an opening swipe that began off the edge counts too.
      const swipe = startSwipe({ isOpen: fixture.wasOpen, width: fixture.width, tab: 'lyrics' });
      replay(swipe, fixture, { target: fixture.wasOpen ? swipe.rowEl : swipe.pageEl });
      assert.deepEqual(swipe.calls, [fixture.expectOpen ? 'show' : 'hide']);
    });
  }
});

// A tap on a button, the scrim or a page: sidebar.js flips its state, and
// the sidebar moves there on the swipe's spring.
describe('opening and shutting by tap', () => {
  function tapTo(swipe, isOpen) {
    if (isOpen) swipe.window.Sidebar.show();
    else swipe.window.Sidebar.hide();
    swipe.handlers['sidebar-change']();
  }

  // sidebar.js says so when told to shut even if it was shut: opening a page
  // or an extension's panel closes it. Sprung from the other end anyway, it
  // flashed fully open and sprang shut, over the screen sliding in.
  it('told to shut while shut and still, moves nothing', () => {
    const swipe = startSwipe();
    swipe.document.body.classList.add('sidebar-animate');
    tapTo(swipe, false);
    assert.equal(offsetOf(swipe), null);
    assert.equal(runFrame(swipe), 0);
    assert.equal(swipe.document.body.classList.contains('sidebar-dragging'), false);
  });

  it('told to open while open and still, moves nothing', () => {
    const swipe = startSwipe({ isOpen: true });
    swipe.document.body.classList.add('sidebar-animate');
    tapTo(swipe, true);
    assert.equal(offsetOf(swipe), null);
    assert.equal(runFrame(swipe), 0);
  });

  it('shut by tap and at rest, told to shut again, moves nothing', () => {
    const swipe = startSwipe();
    swipe.document.body.classList.add('sidebar-animate');
    tapTo(swipe, true);
    runToRest(swipe);
    tapTo(swipe, false);
    runToRest(swipe);
    tapTo(swipe, false);
    assert.equal(offsetOf(swipe), null);
    assert.equal(runFrame(swipe), 0);
  });

  // After a swipe sidebar.js learns the end only at rest, so while the
  // spring still carries it open, a close changes nothing there yet: the
  // sidebar must still turn and head shut.
  it('told to shut while a swipe still springs it open, heads shut', () => {
    const swipe = startSwipe();
    swipe.document.body.classList.add('sidebar-animate');
    swipe.handlers.touchstart(at(swipe, 0, touchEvent(5, 200, 0, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 10, touchEvent(25, 200, 10, swipe.pageEl)));
    swipe.handlers.touchmove(at(swipe, 100, touchEvent(205, 200, 100, swipe.pageEl)));
    swipe.handlers.touchend(at(swipe, 100, touchEvent(205, 200, 100, swipe.pageEl)));
    runFrame(swipe);
    tapTo(swipe, false);
    // At rest the inline style goes, so the last spot it was moved to counts.
    const offsets = runToRest(swipe).filter(offset => offset !== null);
    assert.ok(Math.abs(offsets.at(-1) + SIDEBAR_WIDTH) < 1, `came to rest at ${offsets.at(-1)}`);
    assert.equal(swipe.window.Sidebar.isOpen(), false);
  });

  it('springs open from shut, on the same curve as a release', () => {
    const swipe = startSwipe();
    swipe.document.body.classList.add('sidebar-animate');
    tapTo(swipe, true);
    assert.equal(offsetOf(swipe), -SIDEBAR_WIDTH);
    assert.ok(swipe.document.body.classList.contains('sidebar-dragging'));
    const offsets = runToRest(swipe);
    const expected = swipe.window.Spring.springAt({ from: -SIDEBAR_WIDTH, to: 0, velocity: 0, elapsedMs: FRAME_MS }).offset;
    assert.ok(Math.abs(offsets[0] - expected) < 1, `first frame ${offsets[0]} vs ${expected}`);
    assert.equal(swipe.sidebarEl.style.transform, undefined);
    assert.equal(swipe.document.body.classList.contains('sidebar-dragging'), false);
    // sidebar.js was told once, by the tap, not again at rest.
    assert.deepEqual(swipe.calls, ['show']);
  });

  it('springs shut from open, and lets touches through on the way', () => {
    const swipe = startSwipe({ isOpen: true });
    swipe.document.body.classList.add('sidebar-animate');
    tapTo(swipe, false);
    assert.equal(swipe.scrimEl.style.pointerEvents, 'none');
    assert.ok(swipe.window.SidebarSwipe.isShutting());
    runToRest(swipe);
    assert.equal(swipe.sidebarEl.style.transform, undefined);
    assert.deepEqual(swipe.calls, ['hide']);
  });

  it('a tap while it springs turns it around from where it is, at the speed it had', () => {
    const swipe = startSwipe();
    swipe.document.body.classList.add('sidebar-animate');
    tapTo(swipe, true);
    for (let i = 0; i < 6; i++) runFrame(swipe);
    const where = offsetOf(swipe);
    const speed = swipe.window.Spring.springAt({
      from: -SIDEBAR_WIDTH, to: 0, velocity: 0, elapsedMs: 6 * FRAME_MS,
    }).velocity;
    tapTo(swipe, false);
    assert.ok(Math.abs(offsetOf(swipe) - where) < 1, `held at ${offsetOf(swipe)} vs ${where}`);
    const offsets = runToRest(swipe);
    const expected = swipe.window.Spring.springAt({
      from: where, to: -SIDEBAR_WIDTH, velocity: speed, elapsedMs: FRAME_MS,
    }).offset;
    assert.ok(Math.abs(offsets[0] - expected) < 1, `first frame ${offsets[0]} vs ${expected}`);
    // Still moving out a moment, then back: no dead stop at the tap.
    assert.ok(offsets[0] > where, 'carries on the way it was going');
    assert.ok(Math.min(...offsets) < where, 'then heads back shut');
    assert.equal(swipe.state.isOpen, false);
  });

  it('calmed motion keeps the plain slide', () => {
    const swipe = startSwipe({ isMotionReduced: true });
    swipe.document.body.classList.add('sidebar-animate');
    tapTo(swipe, true);
    assert.equal(runFrame(swipe), 0);
    assert.equal(swipe.sidebarEl.style.transform, undefined);
  });

  it('a docked sidebar takes no spring', () => {
    const swipe = startSwipe({ isDocked: true });
    swipe.document.body.classList.add('sidebar-animate');
    tapTo(swipe, true);
    assert.equal(runFrame(swipe), 0);
    assert.equal(swipe.sidebarEl.style.transform, undefined);
  });
});

// Quick taps on the notebook button: open, the scrim lies over the button,
// so every other tap lands on the scrim while the sidebar still moves.
describe('a touch on the scrim while it moves', () => {
  function openingSwipe() {
    const swipe = startSwipe();
    swipe.document.body.classList.add('sidebar-animate');
    swipe.window.Sidebar.show();
    swipe.handlers['sidebar-change']();
    for (let i = 0; i < 4; i++) runFrame(swipe);
    return swipe;
  }

  it('does not freeze it: a tap leaves the spring running', () => {
    const swipe = openingSwipe();
    const before = offsetOf(swipe);
    const t = swipe.clock.now;
    swipe.handlers.touchstart(at(swipe, t, touchEvent(300, 600, t, swipe.scrimEl)));
    runFrame(swipe);
    assert.ok(offsetOf(swipe) > before, 'still opening under the finger');
    swipe.handlers.touchend(at(swipe, t + 80, touchEvent(300, 600, t + 80, swipe.scrimEl)));
    runToRest(swipe);
    assert.equal(swipe.state.isOpen, true);
  });

  it('grabs it once it drags, from where it had got to', () => {
    const swipe = openingSwipe();
    const t = swipe.clock.now;
    swipe.handlers.touchstart(at(swipe, t, touchEvent(300, 600, t, swipe.scrimEl)));
    runFrame(swipe);
    swipe.handlers.touchmove(at(swipe, t + 20, touchEvent(285, 600, t + 20, swipe.scrimEl)));
    const grabbed = offsetOf(swipe);
    swipe.handlers.touchmove(at(swipe, t + 40, touchEvent(275, 600, t + 40, swipe.scrimEl)));
    assert.ok(Math.abs(offsetOf(swipe) - (grabbed - 10)) < 1, `follows the finger from ${grabbed}`);
    assert.equal(runFrame(swipe), 0, 'the spring let go');
  });
});
