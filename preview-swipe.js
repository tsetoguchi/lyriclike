// On a phone, a preview opened from the side panel swipes back to it, as
// iOS's own Back swipe does. A drag right anywhere on the preview slides it
// off with the finger and shows the side panel waiting under it. Let go past
// half the width, or flick it, and it closes as the phone's Back button
// would (page-preview.js); otherwise it springs back. While a preview is up
// this is the only swipe right, so the sidebar stays put (sidebar-swipe.js).
// As in iOS Notes, only the page slides: the preview's bar holds still over
// it, its Back stays as it is, and its other buttons and the bottom bar's
// fade as the side panel's own take their place.
(function definePreviewSwipe() {
  'use strict';

  // Let go past the close share of the width, or flicked at the dismiss
  // speed, the preview closes (tokens.css).
  const CLOSE_TOKEN = '--preview-close-share';
  const FLICK_TOKEN = '--dismiss-flick';
  const PANEL_SELECTOR = '.lyrics-panel';
  // The bar an extension gave the preview: whatever in it isn't the words.
  const BAR_SELECTOR = '#page-preview > :not(.preview-sheet)';
  // On <body>, 1 to 0 as the preview goes: how much of its buttons shows.
  const FADE_PROPERTY = '--preview-swipe-fade';
  const MAIN_SELECTOR = '.main';
  const SIDE_PANEL_CLASS = 'has-side-panel';
  // On .main: the side panel shows under the preview while it moves.
  const SWIPING_CLASS = 'is-preview-swiping';
  // On .main: the finger has let go and the transition carries it on.
  const SETTLING_CLASS = 'is-preview-settling';
  // Dims the side panel as the preview covers it, from below its bar.
  const DIM_SELECTOR = '.swipe-dim';
  const SIDE_BAR_SELECTOR = '.side-panel > * > :first-child';
  // The settle's length in styles.css, so the clean-up waits it out.
  const SETTLE_TOKEN = '--duration-slow';

  let drag = null;
  // Pure: whether a drag has gone far enough right that letting go closes.
  function isPastShare({ dx, width }) {
    return dx > width * readMotionNumber(CLOSE_TOKEN);
  }

  // Pure: whether a drag let go here closes the preview. A flick back left
  // keeps it however far it went.
  function isClosedAfterRelease({ dx, elapsedMs, width }) {
    const speed = elapsedMs > 0 ? dx / elapsedMs : 0;
    const flick = readMotionNumber(FLICK_TOKEN);
    if (speed >= flick) return true;
    if (speed <= -flick) return false;
    return isPastShare({ dx, width });
  }

  function isPhone() {
    return typeof window.isMobileView === 'function' && window.isMobileView();
  }

  function isBusy() {
    if (window.Sidebar && window.Sidebar.isOpen()) return true;
    return Boolean(window.isCoachTourOpen && window.isCoachTourOpen());
  }

  // Whether a swipe right now is this file's: a preview on a phone with a
  // side panel waiting under it. sidebar-swipe.js asks too.
  function isActive() {
    if (!isPhone() || !window.PagePreview || !window.PagePreview.isOpen()) return false;
    const main = document.querySelector(MAIN_SELECTOR);
    return Boolean(main) && main.classList.contains(SIDE_PANEL_CLASS);
  }

  // A row that scrolls sideways, or a selection's ends, keep their drags.
  function canStartAt(target) {
    const panel = target.closest && target.closest(PANEL_SELECTOR);
    if (!panel) return false;
    const tabs = window.TabSwipe;
    return !tabs || tabs.canSwipeFrom(target);
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1 || !isActive() || isBusy()) return;
    if (!canStartAt(event.target)) return;
    const touch = event.touches[0];
    drag = {
      panel: event.target.closest(PANEL_SELECTOR), main: document.querySelector(MAIN_SELECTOR),
      bar: document.querySelector(BAR_SELECTOR),
      startX: touch.clientX, startY: touch.clientY, startedAt: event.timeStamp,
      isDragging: false, dx: 0,
    };
  }

  // The first moves past the slop decide: rightward is this drag; a scroll,
  // or a swipe left, is left alone.
  function isDragRight(dx, dy) {
    if (!window.Swipe.isPastSlop(dx, dy)) return null;
    return dx > Math.abs(dy);
  }

  function beginDrag() {
    drag.isDragging = true;
    drag.width = drag.panel.offsetWidth;
    drag.main.classList.remove(SETTLING_CLASS);
    drag.main.classList.add(SWIPING_CLASS);
    startDimBelowSideBar(drag.main);
  }

  // The side panel shows once the class is on, so its bar can be measured.
  function startDimBelowSideBar(main) {
    const dim = document.querySelector(DIM_SELECTOR);
    const bar = document.querySelector(SIDE_BAR_SELECTOR);
    if (!dim || !bar) return;
    const top = bar.getBoundingClientRect().bottom - main.getBoundingClientRect().top;
    dim.style.top = `${Math.max(0, top)}px`;
  }

  // The panel moves; its bar moves back the same, so on screen it stays.
  function placeAt({ panel, bar }, offset, width) {
    panel.style.transform = `translateX(${offset}px)`;
    if (bar) bar.style.transform = `translateX(${-offset}px)`;
    const fade = width > 0 ? 1 - offset / width : 1;
    document.body.style.setProperty(FADE_PROPERTY, String(fade));
  }

  function followFinger() {
    placeAt(drag, Math.max(0, Math.min(drag.width, drag.dx)), drag.width);
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    drag.dx = touch.clientX - drag.startX;
    if (!drag.isDragging) {
      const isRight = isDragRight(drag.dx, touch.clientY - drag.startY);
      if (isRight === null) return;
      if (!isRight) {
        drag = null;
        return;
      }
      beginDrag();
    }
    event.preventDefault();
    followFinger();
  }

  function readSettleMs() {
    return typeof window.readMotionMs === 'function' ? window.readMotionMs(SETTLE_TOKEN) : 0;
  }

  function clearDrag({ panel, main, bar }) {
    main.classList.remove(SWIPING_CLASS, SETTLING_CLASS);
    panel.style.removeProperty('transform');
    if (bar) bar.style.removeProperty('transform');
    document.body.style.removeProperty(FADE_PROPERTY);
    const dim = document.querySelector(DIM_SELECTOR);
    if (dim) dim.style.removeProperty('top');
  }

  // Closed the same way as the phone's Back button, so whatever opened the
  // preview hears it close just as it would from there.
  function finishClose(ended) {
    if (window.PagePreview && window.PagePreview.isOpen()) window.PagePreview.close();
    clearDrag(ended);
  }

  // The panel's transition carries it on from where the finger left it.
  function settle(ended, isClosed) {
    ended.main.classList.add(SETTLING_CLASS);
    if (isClosed) {
      placeAt(ended, ended.width, ended.width);
      setTimeout(() => finishClose(ended), readSettleMs());
      return;
    }
    placeAt(ended, 0, ended.width);
    setTimeout(() => clearDrag(ended), readSettleMs());
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended || !ended.isDragging) return;
    settle(ended, isClosedAfterRelease({
      dx: ended.dx, elapsedMs: event.timeStamp - ended.startedAt, width: ended.width,
    }));
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && ended.isDragging) settle(ended, false);
  }

  window.Swipe.listen({ start: onTouchStart, move: onTouchMove, end: onTouchEnd, cancel: onTouchCancel });

  window.PreviewSwipe = { isActive, isClosedAfterRelease, isPastShare };
})();
