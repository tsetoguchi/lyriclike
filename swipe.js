// The finger side every phone swipe shares: the sidebar (sidebar-swipe.js),
// the rhymes (tab-swipe.js), the Back swipe (preview-swipe.js) and the
// meaning sheet (sheet-drag.js). Each file keeps its own rules for where a
// drag may start and where it rests; this holds what they all did alike:
// hearing the touches, the slop before a drag picks a direction, and the
// finger's samples for its speed at release. Let go, spring.js carries what
// moved. No swipe plays haptics (haptics.js says why).
(function defineSwipe(root) {
  'use strict';

  // Movement before a drag picks a direction (tokens.css).
  const SLOP_TOKEN = '--touch-slop';
  // A finger still inside the slop after this long is held, not swiping. The
  // owner's meant swipes all left the slop within 180ms
  // (test/fixtures/swipe-feel).
  const HOLD_TOKEN = '--duration-hold';

  // Pure: whether a finger has moved far enough, either way, to tell a drag
  // from a tap.
  function isPastSlop(dx, dy) {
    const slop = readMotionNumber(SLOP_TOKEN);
    return Math.abs(dx) >= slop || Math.abs(dy) >= slop;
  }

  // Pure: whether a finger leaving the slop now had been held still first. On
  // the lyrics that is the phone's own press and hold, which moves the
  // cursor, so no swipe may take it.
  function isAfterHold(startedAt, timeStamp) {
    return timeStamp - startedAt >= readMotionNumber(HOLD_TOKEN);
  }

  // The finger's place along the axis ('x' or 'y') as it moves, kept for its
  // speed at release (spring.js reads the samples' x).
  function addSample(samples, touch, timeStamp, axis = 'x') {
    samples.push({ x: axis === 'y' ? touch.clientY : touch.clientX, t: timeStamp });
  }

  // The finger's speed in px per ms as it let go, the lifting touch counted
  // when there is one.
  function releaseSpeed(samples, event, axis = 'x') {
    const touch = event.changedTouches && event.changedTouches[0];
    const all = [...samples];
    if (touch) addSample(all, touch, event.timeStamp, axis);
    return root.Spring.releaseVelocity(all, event.timeStamp);
  }

  // How far, in px, the finger has gone sideways from where it touched down
  // (drag.startX) as it lets go.
  function travelAt(drag, event) {
    const touch = event.changedTouches && event.changedTouches[0];
    return touch ? touch.clientX - drag.startX : 0;
  }

  // Hears a swipe's touches on the whole page. Only the move may stop the
  // page scrolling under a drag, so it alone is not passive.
  function listen({ start, move, end, cancel }) {
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', cancel, { passive: true });
  }

  root.Swipe = { isPastSlop, isAfterHold, addSample, releaseSpeed, travelAt, listen };
})(window);
