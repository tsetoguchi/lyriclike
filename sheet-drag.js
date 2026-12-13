// On a phone a word's meaning opens as a sheet from the bottom, with a grip
// on top. A drag down on it follows the finger, and the dim behind it fades
// as it goes. Let go far enough down, or flick it, and it slides away;
// otherwise it springs back. A meaning long enough to scroll only gives up
// the drag once it is scrolled to its top, so reading it never closes it.
// Share and Invite open as the same kind of sheet and drag the same way.
(function defineSheetDrag() {
  'use strict';

  // The sheets a drag can close. A meaning's dim is its own layer, so it
  // fades by its opacity; a popup sits inside its dim, so only the dim's
  // colour fades (--sheet-dim), and letting go presses its X.
  const KINDS = [
    {
      sheet: '.def-popup',
      scrimOf: () => document.querySelector('.def-overlay'),
      dim: (scrim, share) => { scrim.style.opacity = String(share); },
      undim: scrim => scrim.style.removeProperty('opacity'),
      close: () => {
        if (typeof window.closeDefinition === 'function') window.closeDefinition();
      },
    },
    {
      sheet: '.sheet-overlay > .modal-panel',
      scrimOf: sheet => sheet.parentElement,
      dim: (scrim, share) => { scrim.style.setProperty('--sheet-dim', String(share)); },
      undim: scrim => scrim.style.removeProperty('--sheet-dim'),
      close: (sheet, scrim) => {
        const x = sheet.querySelector('.modal-close');
        if (x) x.click();
        // The panel stays in the page, so it must open next time where it
        // should, once its close has faded it out.
        setTimeout(() => {
          sheet.style.removeProperty('transform');
          sheet.classList.remove(SETTLING_CLASS);
          if (scrim) {
            scrim.style.removeProperty('--sheet-dim');
            scrim.classList.remove(SETTLING_CLASS);
          }
        }, readMotionMs(SETTLE_TOKEN));
      },
    },
  ];
  // Let go past this share of the sheet's height, it closes.
  const CLOSE_SHARE = 1 / 3;
  // A flick down this fast closes it however far it went.
  const FLICK_PX_PER_MS = 0.5;
  // Movement before the drag picks a direction; sideways is not this drag's.
  const SLOP_PX = 10;
  // Pulled up, the sheet gives only this much, so it can't leave the bottom.
  const UP_GIVE = 0.15;
  const DRAGGING_CLASS = 'is-dragging';
  const SETTLING_CLASS = 'is-settling';
  // The settle's length in styles.css, so the clean-up waits it out.
  const SETTLE_TOKEN = '--duration-slow';

  let drag = null;

  // Pure: whether a drag has gone far enough down that letting go closes it.
  function isPastShare({ dy, height }) {
    return dy > height * CLOSE_SHARE;
  }

  // Pure: whether a drag let go here closes the sheet.
  function isClosedAfterRelease({ dy, elapsedMs, height }) {
    const speed = elapsedMs > 0 ? dy / elapsedMs : 0;
    if (speed >= FLICK_PX_PER_MS) return true;
    return isPastShare({ dy, height });
  }

  // haptics.js may be missing (an older bundle); then nothing plays.
  function feel(moment) {
    if (window.AppHaptics) window.AppHaptics[moment]();
  }

  // One tick as the drag crosses the line where letting go closes it, and
  // none again until it has gone back up over the line.
  function tickAtShare() {
    const isPast = isPastShare(drag);
    if (isPast && !drag.isPast) feel('tick');
    drag.isPast = isPast;
  }

  function isPhone() {
    return typeof window.isMobileView === 'function' && window.isMobileView();
  }

  function onTouchStart(event) {
    drag = null;
    noteTouchedField(event);
    if (event.touches.length !== 1 || !isPhone()) return;
    if (!event.target.closest) return;
    let sheet = null;
    const kind = KINDS.find(each => (sheet = event.target.closest(each.sheet)));
    if (!kind) return;
    const touch = event.touches[0];
    drag = {
      kind, sheet, startX: touch.clientX, startY: touch.clientY,
      startedAt: event.timeStamp, isDragging: false, dy: 0, isPast: false,
    };
  }

  // Down from a sheet at its top is a drag; anything else is a scroll, or
  // another file's sideways swipe, and is left alone.
  function isDragDown(dx, dy, sheet) {
    if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return null;
    return dy > Math.abs(dx) && sheet.scrollTop <= 0;
  }

  function beginDrag() {
    drag.isDragging = true;
    drag.height = drag.sheet.offsetHeight;
    drag.scrim = drag.kind.scrimOf(drag.sheet);
    drag.sheet.classList.add(DRAGGING_CLASS);
    if (drag.scrim) drag.scrim.classList.add(DRAGGING_CLASS);
    feel('startTicks');
  }

  function followFinger() {
    const offset = drag.dy < 0 ? drag.dy * UP_GIVE : drag.dy;
    drag.sheet.style.transform = `translateY(${offset}px)`;
    if (drag.scrim) {
      const share = Math.max(0, Math.min(1, offset / drag.height));
      drag.kind.dim(drag.scrim, 1 - share);
    }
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
    followFinger();
    tickAtShare();
  }

  // The sheet's transition carries it on from where the finger left it.
  function settle(ended, isClosed) {
    feel('endTicks');
    const { kind, sheet, scrim } = ended;
    sheet.classList.remove(DRAGGING_CLASS);
    sheet.classList.add(SETTLING_CLASS);
    if (scrim) {
      scrim.classList.remove(DRAGGING_CLASS);
      scrim.classList.add(SETTLING_CLASS);
    }
    if (isClosed) {
      sheet.style.transform = 'translateY(100%)';
      if (scrim) kind.dim(scrim, 0);
      setTimeout(() => {
        // A new word may have opened its own sheet meanwhile.
        if (sheet.isConnected) kind.close(sheet, scrim);
      }, readMotionMs(SETTLE_TOKEN));
      return;
    }
    sheet.style.removeProperty('transform');
    if (scrim) kind.undim(scrim);
    setTimeout(() => {
      sheet.classList.remove(SETTLING_CLASS);
      if (scrim) scrim.classList.remove(SETTLING_CLASS);
    }, readMotionMs(SETTLE_TOKEN));
  }

  function onTouchEnd(event) {
    raiseForTyping(event);
    const ended = drag;
    drag = null;
    if (!ended || !ended.isDragging) return;
    settle(ended, isClosedAfterRelease({
      dy: ended.dy, elapsedMs: event.timeStamp - ended.startedAt, height: ended.height,
    }));
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && ended.isDragging) settle(ended, false);
  }

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  // Not passive: a drag down must stop the sheet's own scroll under it.
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd);
  document.addEventListener('touchcancel', onTouchCancel);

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

  const FIELD_SELECTOR = 'input, textarea';
  // Further than this between touch and lift, it was not a tap.
  const TAP_SLOP_PX = 10;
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
    if (before === after || !panel.animate || isMotionReduced()) return;
    panel.animate(
      [{ transform: `translateY(${before - after}px)` }, { transform: 'none' }],
      { duration: readMotionMs(SETTLE_TOKEN), easing: readMotionEase('--ease-pop') },
    );
  }

  function noteTouchedField(event) {
    const field = event.target.closest && event.target.closest(FIELD_SELECTOR);
    const touch = event.touches && event.touches[0];
    touchedField = field && touch ? { field, x: touch.clientX, y: touch.clientY } : null;
  }

  function raiseForTyping(event) {
    const touched = touchedField;
    touchedField = null;
    if (!touched || !isPhone()) return;
    const lift = event.changedTouches && event.changedTouches[0];
    if (!lift || Math.hypot(lift.clientX - touched.x, lift.clientY - touched.y) > TAP_SLOP_PX) return;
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

  // After keyboard-inset.js has set the new size.
  document.addEventListener('focusout', () => requestAnimationFrame(lowerAfterTyping));
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => requestAnimationFrame(lowerAfterTyping));
  }

  window.SheetDrag = { isClosedAfterRelease, isPastShare };
})();
