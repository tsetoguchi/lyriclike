// page-swipe.js: on a phone, a page with a back arrow in its top row (the
// account page's Change password, Send feedback, Delete account) follows a
// drag right, and let go it springs on spring.js's spring: off the edge it
// goes back as its arrow would, else home.
//
//   node --test test/gestures/page-swipe.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';
import { loadMobileView } from '../support/mobile-view.mjs';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const WIDTH = 390;
const SLOW_MS = 1000;

function startSwipe({ isPhone = true, isPageOpen = true, isOnPage = true, isInField = false, shownX = 0 } = {}) {
  const calls = [];
  const springs = [];
  const classes = new Set(isPageOpen ? ['is-page', 'open'] : ['is-page']);
  const backEl = {
    click: () => {
      calls.push('back');
      classes.delete('open');
    },
  };
  const pageEl = {
    style: { removeProperty(name) { delete this[name]; } },
    offsetWidth: WIDTH,
    classList: { contains: name => classes.has(name) },
    querySelector: selector => (selector === '.account-subpage-back' ? backEl : null),
    contains: () => isOnPage,
  };
  const targetEl = { closest: selector => (isInField && selector.startsWith('input') ? {} : null) };
  const handlers = {};
  const frames = [];
  const window = { matchMedia: () => ({ matches: isPhone }) };
  const document = {
    querySelector: selector => (selector === '.is-page.open' && classes.has('open') ? pageEl : null),
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
  };
  const context = vm.createContext({
    window, document, ...motionGlobals,
    requestAnimationFrame: run => frames.push(run),
    cancelAnimationFrame: () => {},
    performance: { now: () => 0 },
    queueMicrotask,
    // The page's place as it shows: still sliding in, it is part way.
    getComputedStyle: () => ({ transform: shownX ? `matrix(1, 0, 0, 1, ${shownX}, 0)` : 'none' }),
    DOMMatrixReadOnly: class {
      constructor(text) {
        this.m41 = Number(text.split(',')[4]);
      }
    },
  });
  loadMobileView(context);
  vm.runInContext(read('spring.js'), context);
  vm.runInContext(read('swipe.js'), context);
  // The spring itself is spring.js's, tested on its own; here it is
  // recorded, and comes to rest when the test says.
  window.Spring.start = options => {
    const handle = { to: options.to, stop: () => options.from, release: () => calls.push('release') };
    springs.push({ ...options, handle, rest: () => options.onRest(handle) });
    return handle;
  };
  vm.runInContext(read('page-swipe.js'), context);
  const runFrames = () => frames.splice(0).forEach(run => run());
  return { window, handlers, calls, springs, pageEl, targetEl, runFrames };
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

// Drags from fromX through each x in path, 10ms apart, and lets go at the
// last x at endMs.
function drag(swipe, { fromX = 20, path, endMs = SLOW_MS, dy = 0 }) {
  swipe.handlers.touchstart(touchEvent(fromX, 300, 0, swipe.targetEl));
  const moves = path.map((x, index) => {
    const move = touchEvent(x, 300 + dy * (index + 1), (index + 1) * 10, swipe.targetEl);
    swipe.handlers.touchmove(move);
    return move;
  });
  swipe.handlers.touchend(touchEvent(path.at(-1), 300, endMs, swipe.targetEl));
  return moves;
}

describe('swiping back from a page', () => {
  it('follows the finger with the page\'s own slide off', () => {
    const swipe = startSwipe();
    swipe.handlers.touchstart(touchEvent(20, 300, 0, swipe.targetEl));
    const move = touchEvent(170, 300, 10, swipe.targetEl);
    swipe.handlers.touchmove(move);
    assert.equal(move.isPrevented, true);
    assert.equal(swipe.pageEl.style.transform, 'translateX(150px)');
    assert.equal(swipe.pageEl.style.transition, 'none');
    assert.equal(swipe.window.PageSwipe.isActive(), true);
  });

  it('let go past half the width, it springs off and goes back as its arrow does', () => {
    const swipe = startSwipe();
    drag(swipe, { path: [100, 160, 220, 260] });
    assert.equal(swipe.springs.length, 1);
    assert.equal(swipe.springs[0].from, 240);
    assert.equal(swipe.springs[0].to, WIDTH);
    swipe.springs[0].rest();
    assert.deepEqual(swipe.calls, ['release', 'back']);
    swipe.runFrames();
    assert.equal(swipe.pageEl.style.transform, undefined);
    assert.equal(swipe.pageEl.style.transition, undefined);
  });

  it('short of half, slowly, it springs home and stays', () => {
    const swipe = startSwipe();
    drag(swipe, { path: [60, 100, 140] });
    assert.equal(swipe.springs[0].to, 0);
    swipe.springs[0].rest();
    assert.deepEqual(swipe.calls, ['release']);
    assert.equal(swipe.pageEl.style.transform, undefined);
    // Let back in on an open page, its slide in would play a second time.
    assert.equal(swipe.pageEl.style.animation, 'none');
  });

  it('a quick flick goes back however short, starting at the finger\'s speed', () => {
    const swipe = startSwipe();
    drag(swipe, { path: [50, 80, 110], endMs: 40 });
    assert.equal(swipe.springs[0].to, WIDTH);
    assert.ok(swipe.springs[0].velocity > 1, String(swipe.springs[0].velocity));
  });

  it('a drag down scrolls the page, and a drag left does nothing', () => {
    const down = startSwipe();
    const moves = drag(down, { path: [25, 30], dy: 60 });
    assert.equal(moves[1].isPrevented, false);
    assert.equal(down.springs.length, 0);
    const left = startSwipe();
    drag(left, { fromX: 200, path: [150, 100] });
    assert.equal(left.springs.length, 0);
  });

  it('a drag in a text field moves its caret, not the page', () => {
    const swipe = startSwipe({ isInField: true });
    drag(swipe, { path: [100, 200, 300] });
    assert.equal(swipe.springs.length, 0);
    assert.equal(swipe.pageEl.style.transform, undefined);
  });

  it('grabbed while it springs, it stops under the finger and follows', () => {
    const swipe = startSwipe();
    drag(swipe, { path: [100, 160, 220, 260] });
    swipe.handlers.touchstart(touchEvent(300, 300, 1100, swipe.targetEl));
    swipe.handlers.touchmove(touchEvent(280, 300, 1110, swipe.targetEl));
    assert.equal(swipe.pageEl.style.transform, 'translateX(220px)');
    // The first spring, caught, never goes back.
    swipe.springs[0].rest();
    assert.deepEqual(swipe.calls, []);
  });

  it('grabbed while it still slides in, it goes on from where it shows', () => {
    const swipe = startSwipe({ shownX: 300 });
    swipe.handlers.touchstart(touchEvent(350, 300, 0, swipe.targetEl));
    swipe.handlers.touchmove(touchEvent(370, 300, 10, swipe.targetEl));
    assert.equal(swipe.pageEl.style.transform, 'translateX(320px)');
    assert.equal(swipe.pageEl.style.animation, 'none');
  });

  it('only on a phone, with a page up', () => {
    for (const options of [{ isPhone: false }, { isPageOpen: false }]) {
      const swipe = startSwipe(options);
      drag(swipe, { path: [100, 200, 300] });
      assert.equal(swipe.springs.length, 0);
      assert.equal(swipe.window.PageSwipe.isActive(), false);
    }
  });
});

describe('the slide in comes back on the next opening', () => {
  it('account-subpage.js clears the held-off slide as it shapes a page', () => {
    const source = read('account-subpage.js');
    const shape = source.slice(source.indexOf('function shape('), source.indexOf('function isOpen('));
    assert.match(shape, /overlay\.style\.removeProperty\('animation'\)/);
    assert.doesNotMatch(read('page-swipe.js'), /removeProperty\('animation'\)/);
  });
});

describe('the other swipes stand down while a page is up', () => {
  it('the sidebar and the tabs ask page-swipe.js', () => {
    assert.match(read('sidebar-swipe.js'), /PageSwipe\.isActive\(\)\) return false/);
    assert.match(read('tab-swipe.js'), /PageSwipe\.isActive\(\)\) return true/);
    assert.match(read('index.html'), /<script src="page-swipe\.js"><\/script>/);
  });
});
