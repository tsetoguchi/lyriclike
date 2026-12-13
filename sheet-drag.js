// On a phone a word's meaning opens as a sheet from the bottom, with a grip
// on top. A drag down on it follows the finger, and the dim behind it fades
// as it goes. Let go far enough down, or flick it, and it slides away;
// otherwise it springs back. Either way it moves on the spring the other
// swipes share (spring.js), starting at the finger's own speed. A meaning
// long enough to scroll only gives up the drag once it is scrolled to its
// top, so reading it never closes it.
(function defineSheetDrag() {
  'use strict';

  const SHEET_SELECTOR = '.def-popup';
  const SCRIM_SELECTOR = '.def-overlay';
  // Let go past the close share of the sheet's height, or flicked down at
  // the dismiss speed, it closes. Pulled up, it gives only the up give, so it
  // can't leave the bottom. All in tokens.css.
  const CLOSE_TOKEN = '--sheet-close-share';
  const FLICK_TOKEN = '--dismiss-flick';
  const UP_GIVE_TOKEN = '--sheet-up-give';
  // Once a finger has moved it, the sheet and its dim are the script's: the
  // opening slide must not hold them, nor play again after.
  const MOVED_CLASS = 'is-moved';

  // The finger's side (the slop, its speed, the haptics) is swipe.js's.
  const { feel } = window.Swipe;

  let drag = null;
  // The spring carrying the sheet after a release, if it is still moving.
  let spring = null;

  // Pure: whether a drag has gone far enough down that letting go closes it.
  function isPastShare({ dy, height }) {
    return dy > height * readMotionNumber(CLOSE_TOKEN);
  }

  // Pure: whether a drag let go here closes the sheet.
  function isClosedAfterRelease({ dy, elapsedMs, height }) {
    const speed = elapsedMs > 0 ? dy / elapsedMs : 0;
    if (speed >= readMotionNumber(FLICK_TOKEN)) return true;
    return isPastShare({ dy, height });
  }

  function isPhone() {
    return typeof window.isMobileView === 'function' && window.isMobileView();
  }

  // motion.js may be missing (an older bundle); then motion is full.
  function isMotionCalm() {
    return typeof isMotionReduced === 'function' && isMotionReduced();
  }

  function onTouchStart(event) {
    drag = null;
    // Sliding away or back, it is gone or home in a moment: left be.
    if (event.touches.length !== 1 || !isPhone() || spring) return;
    const sheet = event.target.closest && event.target.closest(SHEET_SELECTOR);
    if (!sheet) return;
    const touch = event.touches[0];
    drag = {
      sheet, startX: touch.clientX, startY: touch.clientY,
      startedAt: event.timeStamp, isDragging: false, dy: 0, isPast: false, samples: [],
    };
  }

  // Down from a sheet at its top is a drag; anything else is a scroll, or
  // another file's sideways swipe, and is left alone.
  function isDragDown(dx, dy, sheet) {
    if (!window.Swipe.isPastSlop(dx, dy)) return null;
    return dy > Math.abs(dx) && sheet.scrollTop <= 0;
  }

  // What moves: the sheet, and the dim fading as far as the sheet is down.
  // Springing home it stops at the bottom edge instead of lifting off it.
  function makeLayers({ sheet, scrim, height }, floor) {
    const layers = [{ el: sheet, frameAt: at => ({ transform: `translateY(${Math.max(floor, at)}px)` }) }];
    if (scrim) {
      const opacityAt = at => String(1 - Math.max(0, Math.min(1, at / height)));
      layers.push({ el: scrim, frameAt: at => ({ opacity: opacityAt(at) }) });
    }
    return layers;
  }

  function beginDrag() {
    drag.isDragging = true;
    drag.height = drag.sheet.offsetHeight;
    drag.scrim = document.querySelector(SCRIM_SELECTOR);
    drag.layers = makeLayers(drag, -Infinity);
    drag.sheet.classList.add(MOVED_CLASS);
    if (drag.scrim) drag.scrim.classList.add(MOVED_CLASS);
    feel('startTicks');
  }

  // Where the sheet shows for the finger's drag: all of it down, a little up.
  function shownAt(dy) {
    return dy < 0 ? dy * readMotionNumber(UP_GIVE_TOKEN) : dy;
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    drag.dy = touch.clientY - drag.startY;
    if (!drag.isDragging) {
      const isDown = isDragDown(touch.clientX - drag.startX, drag.dy, drag.sheet);
      if (isDown === null) return;
      if (!isDown) {
        drag = null;
        return;
      }
      beginDrag();
    }
    event.preventDefault();
    window.Swipe.addSample(drag.samples, touch, event.timeStamp, 'y');
    window.Spring.paintLayers(drag.layers, shownAt(drag.dy));
    window.Swipe.tickOnCrossing(drag, isPastShare(drag));
  }

  // At rest: closed, the meaning goes as any close does; back home, the
  // inline styles go and nothing moves.
  function finish(ended, isClosed) {
    const resting = spring;
    spring = null;
    if (isClosed) {
      // A new word may have opened its own sheet meanwhile.
      if (ended.sheet.isConnected && typeof window.closeDefinition === 'function') window.closeDefinition();
    } else {
      for (const { el, frameAt } of ended.layers) {
        for (const property of Object.keys(frameAt(0))) el.style.removeProperty(property);
      }
    }
    if (resting) resting.release();
  }

  // spring.js carries the sheet on from the finger, at the finger's speed.
  // With motion calmed it is simply there.
  function settle(ended, isClosed, velocity) {
    feel('endTicks');
    if (isMotionCalm()) {
      finish(ended, isClosed);
      return;
    }
    const from = shownAt(ended.dy);
    ended.layers = makeLayers(ended, isClosed ? -Infinity : Math.min(0, from));
    // A spring with nowhere to go rests at once, before start() returns.
    let moving = null;
    let hasRested = false;
    moving = window.Spring.start({
      from, to: isClosed ? ended.height : 0, velocity, layers: ended.layers,
      onRest: () => {
        hasRested = true;
        if (!moving || spring === moving) finish(ended, isClosed);
      },
    });
    if (!hasRested) spring = moving;
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended || !ended.isDragging) return;
    const isClosed = isClosedAfterRelease({
      dy: ended.dy, elapsedMs: event.timeStamp - ended.startedAt, height: ended.height,
    });
    settle(ended, isClosed, window.Swipe.releaseSpeed(ended.samples, event, 'y'));
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && ended.isDragging) settle(ended, false, 0);
  }

  window.Swipe.listen({ start: onTouchStart, move: onTouchMove, end: onTouchEnd, cancel: onTouchCancel });

  window.SheetDrag = { isClosedAfterRelease, isPastShare };
})();
