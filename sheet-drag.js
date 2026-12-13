// On a phone a word's meaning opens as a sheet from the bottom, with a grip
// on top. A drag down on it follows the finger, and the dim behind it fades
// as it goes. Let go far enough down, or flick it, and it slides away;
// otherwise it springs back. Either way it moves on the spring the other
// swipes share (spring.js), starting at the finger's own speed. A meaning
// long enough to scroll only gives up the drag once it is scrolled to its
// top, so reading it never closes it. Share and Invite open as the same kind
// of sheet and drag the same way.
(function defineSheetDrag() {
  'use strict';

  // Let go past the close share of the sheet's height, or flicked down at
  // the dismiss speed, it closes. Pulled up, it gives only the up give, so it
  // can't leave the bottom. All in tokens.css.
  const CLOSE_TOKEN = '--sheet-close-share';
  const FLICK_TOKEN = '--dismiss-flick';
  const UP_GIVE_TOKEN = '--sheet-up-give';
  // A Share or Invite sheet stays in the page once closed. This outlasts its
  // popup's fade out (--duration-base), so it is put back unseen.
  const CLOSE_WAIT_TOKEN = '--duration-slow';
  // Once a finger has moved it, a sheet and its dim are the script's: the
  // opening slide must not hold them meanwhile.
  const MOVED_CLASS = 'is-moved';

  // The sheets a drag can close. A meaning's dim is its own layer, so it
  // fades by its opacity. A popup sits inside its dim, so only the dim's
  // colour fades, and letting go presses its X.
  const KINDS = [
    {
      sheet: '.def-popup',
      scrimOf: () => document.querySelector('.def-overlay'),
      dimAt: () => shown => ({ opacity: String(shown) }),
      close: () => {
        if (typeof window.closeDefinition === 'function') window.closeDefinition();
      },
    },
    {
      sheet: '.sheet-overlay > .modal-panel',
      scrimOf: sheet => sheet.parentElement,
      // Mixed from the dim's own colour, read once, so each step is a plain
      // colour the compositor can play.
      dimAt: scrim => {
        const colour = getComputedStyle(scrim).getPropertyValue('--scrim').trim();
        return shown => ({ backgroundColor: `color-mix(in srgb, ${colour} ${shown * 100}%, transparent)` });
      },
      close: (sheet, putBack) => {
        const x = sheet.querySelector('.modal-close');
        if (x) x.click();
        setTimeout(putBack, readMotionMs(CLOSE_WAIT_TOKEN));
      },
    },
  ];

  // The finger's side (the slop, its speed, the haptics) is swipe.js's.
  const { feel } = window.Swipe;

  let drag = null;
  // The spring carrying a sheet after a release, if it is still moving.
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
    if (event.touches.length !== 1 || !isPhone() || spring || !event.target.closest) return;
    let sheet = null;
    const kind = KINDS.find(each => (sheet = event.target.closest(each.sheet)));
    if (!kind) return;
    const touch = event.touches[0];
    drag = {
      kind, sheet, startX: touch.clientX, startY: touch.clientY,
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
  function makeLayers({ kind, sheet, scrim, height }, floor) {
    const layers = [{ el: sheet, frameAt: at => ({ transform: `translateY(${Math.max(floor, at)}px)` }) }];
    if (scrim) {
      const dimAt = kind.dimAt(scrim);
      layers.push({ el: scrim, frameAt: at => dimAt(1 - Math.max(0, Math.min(1, at / height))) });
    }
    return layers;
  }

  function beginDrag() {
    drag.isDragging = true;
    drag.height = drag.sheet.offsetHeight;
    drag.scrim = drag.kind.scrimOf(drag.sheet);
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

  const cssName = property => property.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

  // Handed back to the CSS, the opening slide would start again; it has
  // already been seen, so it is skipped to its end.
  function skipOpening(el) {
    if (typeof el.getAnimations !== 'function') return;
    for (const animation of el.getAnimations()) {
      if (animation.animationName) animation.finish();
    }
  }

  // The sheet and its dim go back to how the CSS has them, with nothing moving.
  function putBack({ sheet, scrim, layers }) {
    for (const { el, frameAt } of layers) {
      for (const property of Object.keys(frameAt(0))) el.style.removeProperty(cssName(property));
    }
    for (const el of [sheet, scrim]) {
      if (!el) continue;
      el.classList.remove(MOVED_CLASS);
      skipOpening(el);
    }
  }

  // At rest: closed, the sheet goes as any close of it does; back home, it
  // is handed back to the CSS where it already stands.
  function finish(ended, isClosed) {
    const resting = spring;
    spring = null;
    if (!isClosed) putBack(ended);
    // A new word may have opened its own sheet meanwhile.
    else if (ended.sheet.isConnected) ended.kind.close(ended.sheet, () => putBack(ended));
    if (resting) resting.release();
  }

  // spring.js carries the sheet on from the finger, at the finger's speed.
  // With motion calmed it is simply there, and so it is when the finger
  // already pulled it off the bottom: a spring back up to the edge, out of
  // sight, only held the close up.
  function settle(ended, isClosed, velocity) {
    feel('endTicks');
    const from = shownAt(ended.dy);
    if (isMotionCalm() || (isClosed && from >= ended.height)) {
      finish(ended, isClosed);
      return;
    }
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

  // Typing in a Share or Invite sheet raises it to full height, as iOS does
  // for a sheet with a keyboard. Its top then stays put while the keyboard
  // comes and goes: Safari tells the page the keyboard's size late, so a
  // sheet sat on the keyboard would jump on the way up and hang on the way
  // down. It slides back down once the keyboard has gone.
  //
  // A tap on a field rises the sheet first and only then gives the field the
  // cursor, inside the tap so iOS still brings up the keyboard. Given the
  // cursor low on the screen, Safari scrolls the whole page up to clear the
  // keyboard, and that fought the rise; up high it has nothing to clear.
  // Rising on the touch itself would move the field from under the finger.
  const TYPING_CLASS = 'is-typing';
  const TYPING_OVERLAY = '.sheet-overlay';
  // The rise's length and curve (styles.css slides a sheet up the same way).
  const RISE_TOKEN = '--duration-slow';
  // Boxes that bring up the keyboard. Invite's link is read-only: tapped,
  // no keyboard comes, and a sheet raised for one stayed up over nothing.
  const FIELD_SELECTOR = 'input:not([readonly]), textarea:not([readonly])';
  let touchedField = null;

  function isTypingIn(overlay) {
    const field = document.activeElement;
    return Boolean(field && overlay.contains(field) && field.matches(FIELD_SELECTOR));
  }

  function isKeyboardUp() {
    const inset = document.documentElement.style.getPropertyValue('--keyboard-inset');
    return parseFloat(inset) > 0;
  }

  // Moves the panel's top on the compositor from where it was to where the
  // change puts it.
  function slideTop(panel, change) {
    const before = panel.getBoundingClientRect().top;
    change();
    const after = panel.getBoundingClientRect().top;
    if (before === after || !panel.animate || isMotionCalm()) return;
    panel.animate(
      [{ transform: `translateY(${before - after}px)` }, { transform: 'none' }],
      { duration: readMotionMs(RISE_TOKEN), easing: readMotionEase('--ease-pop') },
    );
  }

  function noteTouchedField(event) {
    const field = event.target.closest && event.target.closest(FIELD_SELECTOR);
    const touch = event.touches && event.touches[0];
    touchedField = field && touch ? { field, x: touch.clientX, y: touch.clientY } : null;
  }

  // A finger that moved further than the slop between touch and lift did
  // not tap.
  function raiseForTyping(event) {
    const touched = touchedField;
    touchedField = null;
    if (!touched || !isPhone()) return;
    const lift = event.changedTouches && event.changedTouches[0];
    if (!lift || window.Swipe.isPastSlop(lift.clientX - touched.x, lift.clientY - touched.y)) return;
    const overlay = touched.field.closest(TYPING_OVERLAY);
    if (!overlay || overlay.classList.contains(TYPING_CLASS)) return;
    // The tap's own focus would come after the rise has moved the field.
    event.preventDefault();
    const panel = overlay.querySelector('.modal-panel');
    slideTop(panel, () => {
      overlay.classList.add(TYPING_CLASS);
      touched.field.focus();
    });
  }

  function lowerAfterTyping() {
    for (const overlay of document.querySelectorAll(`${TYPING_OVERLAY}.${TYPING_CLASS}`)) {
      if (isTypingIn(overlay) || isKeyboardUp()) continue;
      const panel = overlay.querySelector('.modal-panel');
      const lower = () => overlay.classList.remove(TYPING_CLASS);
      if (overlay.classList.contains('open')) slideTop(panel, lower);
      else lower();
    }
  }

  document.addEventListener('touchstart', noteTouchedField, { passive: true });
  // Not passive: it stops the tap's own focus (swipe.js hears its touchends
  // passively, so this one is its own).
  document.addEventListener('touchend', raiseForTyping, { passive: false });
  // After keyboard-inset.js has set the new size.
  document.addEventListener('focusout', () => requestAnimationFrame(lowerAfterTyping));
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => requestAnimationFrame(lowerAfterTyping));
  }

  window.SheetDrag = { isClosedAfterRelease, isPastShare };
})();
