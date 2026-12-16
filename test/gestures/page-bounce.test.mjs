// page-bounce.js: on a phone, the account page and the pages over it give
// under a finger pulled past their top or bottom, even with nothing more to
// show, on UIScrollView's rubber band, and spring home on spring.js's spring.
// Their top row holds still.
//
//   node --test test/gestures/page-bounce.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';
import { loadMobileView } from '../support/mobile-view.mjs';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const HEIGHT = 844;

function startBounce({ scrollTop = 0, scrollHeight = HEIGHT, isPhone = true, isOpen = true } = {}) {
  const springs = [];
  const row = (still = false) => ({
    style: { removeProperty(name) { delete this[name]; } },
    hidden: false,
    matches: () => still,
  });
  const top = row(true);
  const rows = [row(), row()];
  const accountPage = {
    hidden: !isOpen, scrollTop, scrollHeight, clientHeight: HEIGHT,
    children: [top, ...rows],
    contains: () => true,
  };
  const handlers = {};
  const window = { matchMedia: () => ({ matches: isPhone }) };
  const document = {
    querySelector: () => null,
    getElementById: id => (id === 'account-menu' ? accountPage : null),
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
  };
  const context = vm.createContext({ window, document, ...motionGlobals });
  loadMobileView(context);
  vm.runInContext(read('spring.js'), context);
  vm.runInContext(read('swipe.js'), context);
  window.Spring.start = options => {
    const handle = { stop: () => options.from, release: () => {} };
    springs.push({ ...options, rest: () => options.onRest(handle) });
    return handle;
  };
  vm.runInContext(read('page-bounce.js'), context);
  return { window, handlers, springs, top, rows };
}

function touchEvent(x, y, timeStamp) {
  let isPrevented = false;
  return {
    touches: [{ clientX: x, clientY: y }],
    changedTouches: [{ clientX: x, clientY: y }],
    timeStamp,
    target: {},
    preventDefault: () => {
      isPrevented = true;
    },
    get isPrevented() {
      return isPrevented;
    },
  };
}

function pull(bounce, { fromY = 300, path, endMs = 1000 }) {
  bounce.handlers.touchstart(touchEvent(200, fromY, 0));
  const moves = path.map((y, index) => {
    const move = touchEvent(200, y, (index + 1) * 10);
    bounce.handlers.touchmove(move);
    return move;
  });
  bounce.handlers.touchend(touchEvent(200, path.at(-1), endMs));
  return moves;
}

const offsetOf = el => Number((el.style.transform || 'translateY(0px)').match(/-?[\d.]+/)[0]);

describe('pulling the account page past its ends', () => {
  it('gives less than the finger, both ways, even with nothing more to show', () => {
    for (const path of [[320, 400, 500], [280, 200, 100]]) {
      const bounce = startBounce();
      bounce.handlers.touchstart(touchEvent(200, 300, 0));
      const moves = path.map((y, index) => {
        const move = touchEvent(200, y, (index + 1) * 10);
        bounce.handlers.touchmove(move);
        return move;
      });
      const moved = offsetOf(bounce.rows[0]);
      const finger = path.at(-1) - 300;
      assert.equal(moves.at(-1).isPrevented, true);
      assert.equal(Math.sign(moved), Math.sign(finger));
      assert.ok(Math.abs(moved) < Math.abs(finger) && Math.abs(moved) > 0, `${moved} for ${finger}`);
      assert.equal(offsetOf(bounce.rows[1]), moved);
      assert.equal(bounce.top.style.transform, undefined, 'the top row holds still');
    }
  });

  it('let go, it springs home on spring.js and lets go of the rows', () => {
    const bounce = startBounce();
    pull(bounce, { path: [320, 400, 500] });
    assert.equal(bounce.springs.length, 1);
    assert.equal(bounce.springs[0].to, 0);
    assert.ok(bounce.springs[0].from > 0);
    bounce.springs[0].rest();
    assert.equal(bounce.rows[0].style.transform, undefined);
  });

  it('with rows left to scroll that way, the drag scrolls them', () => {
    const bounce = startBounce({ scrollTop: 200, scrollHeight: HEIGHT * 2 });
    const moves = pull(bounce, { path: [320, 400] });
    assert.equal(moves[1].isPrevented, false);
    assert.equal(bounce.springs.length, 0);
  });

  it('a sideways drag is left to the Back swipe', () => {
    const bounce = startBounce();
    bounce.handlers.touchstart(touchEvent(50, 300, 0));
    bounce.handlers.touchmove(touchEvent(150, 310, 10));
    bounce.handlers.touchend(touchEvent(150, 310, 20));
    assert.equal(bounce.springs.length, 0);
  });

  it('only on a phone, with the page up', () => {
    for (const options of [{ isPhone: false }, { isOpen: false }]) {
      const bounce = startBounce(options);
      pull(bounce, { path: [320, 400, 500] });
      assert.equal(bounce.springs.length, 0);
    }
  });

  it('the band is UIScrollView\'s, on the page height', () => {
    const { stretched } = startBounce().window.PageBounce;
    const band = motionGlobals.readMotionNumber('--spring-rubber-band');
    const expected = (1 - 1 / ((100 * band) / HEIGHT + 1)) * HEIGHT;
    assert.ok(Math.abs(stretched(100, HEIGHT) - expected) < 0.001);
    assert.ok(Math.abs(stretched(-100, HEIGHT) + expected) < 0.001);
  });
});

describe('catching the rows as they spring home', () => {
  it('a pull up or down takes them on; a sideways drag sends them home', () => {
    const vertical = startBounce();
    pull(vertical, { path: [320, 400, 500] });
    vertical.handlers.touchstart(touchEvent(200, 500, 1100));
    const caughtAt = offsetOf(vertical.rows[0]);
    assert.ok(caughtAt > 0);
    vertical.handlers.touchmove(touchEvent(200, 520, 1110));
    assert.ok(offsetOf(vertical.rows[0]) > caughtAt, 'follows on down');

    const sideways = startBounce();
    pull(sideways, { path: [320, 400, 500] });
    sideways.handlers.touchstart(touchEvent(200, 500, 1100));
    sideways.handlers.touchmove(touchEvent(300, 505, 1110));
    assert.equal(sideways.springs.length, 2);
    assert.equal(sideways.springs[1].to, 0);
    assert.equal(sideways.springs[1].velocity, 0);
  });
});
