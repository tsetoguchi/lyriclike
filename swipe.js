// The finger side every phone swipe shares: the sidebar (sidebar-swipe.js),
// the rhymes (tab-swipe.js), a preview's Back swipe (preview-swipe.js) and the
// meaning sheet (sheet-drag.js). Each file keeps its own rules for where a
// drag may start and where it rests; this holds what they all did alike:
// hearing the touches, the slop before a drag picks a direction, the finger's
// samples for its speed at release, and the haptics. Let go, spring.js
// carries what moved.
(function defineSwipe(root) {
  'use strict';

  // Movement before a drag picks a direction (tokens.css).
  const SLOP_TOKEN = '--touch-slop';

  // Pure: whether a finger has moved far enough, either way, to tell a drag
  // from a tap.
  function isPastSlop(dx, dy) {
    const slop = readMotionNumber(SLOP_TOKEN);
    return Math.abs(dx) >= slop || Math.abs(dy) >= slop;
  }

  // haptics.js may be missing (an older bundle); then nothing plays.
  function feel(moment) {
    if (root.AppHaptics) root.AppHaptics[moment]();
  }

  // One tick as a drag crosses its line (where letting go would switch it),
  // and none again until it has backed over. The drag keeps isPast.
  function tickOnCrossing(drag, isPast) {
    if (isPast && !drag.isPast) feel('tick');
    drag.isPast = isPast;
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

  // Hears a swipe's touches on the whole page. Only the move may stop the
  // page scrolling under a drag, so it alone is not passive.
  function listen({ start, move, end, cancel }) {
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', cancel, { passive: true });
  }

  root.Swipe = { isPastSlop, feel, tickOnCrossing, addSample, releaseSpeed, listen };
})(window);
