// On a phone, a swipe right goes back a screen, as iOS's own Back swipe
// does, from two screens:
//   - a preview opened from the side panel goes back to the side panel
//     (an old version back to the versions list);
//   - the side panel goes back to the page under it (the versions list back
//     to the lyrics).
// A drag right anywhere on the screen slides it off with the finger and
// shows the one it goes back to waiting under it. Let go past half the
// width, or flick it, and it closes as the phone's Back button would
// (back-button.js); otherwise it springs back. While either is up this is
// the only swipe right, so the sidebar stays put (sidebar-swipe.js).
// As in iOS Notes, a preview's bar holds still while its page slides: its
// Back stays as it is, and its other buttons and the bottom bar's fade as
// the side panel's own take their place. The side panel's bar goes with it,
// as the page under it has none; the bottom bar's buttons trade places.
(function definePreviewSwipe() {
  'use strict';

  // Let go past the close share of the width, or flicked at the dismiss
  // speed, the screen closes (tokens.css).
  const CLOSE_TOKEN = '--preview-close-share';
  const FLICK_TOKEN = '--dismiss-flick';
  // A drag is a Back swipe only this many times more across than down, as
  // for every swipe, and a let-go is a flick only once the finger has gone
  // the throw travel.
  const SIDEWAYS_TOKEN = '--swipe-sideways';
  const THROW_TOKEN = '--swipe-throw-travel';
  // On <body>, 1 to 0 as the screen goes: how much of its buttons shows.
  const FADE_PROPERTY = '--preview-swipe-fade';
  const MAIN_SELECTOR = '.main';
  const SIDE_PANEL_CLASS = 'has-side-panel';
  // Dims the screen under as the one going covers it.
  const DIM_SELECTOR = '.swipe-dim';
  // The settle's length in styles.css, so the clean-up waits it out.
  const SETTLE_TOKEN = '--duration-slow';

  // The screens a swipe right goes back from, topmost first. mover slides
  // with the finger; bar, if any, is moved back as far, so it holds still;
  // dimFrom is the bar of the screen under, which the dim starts below. On
  // .main, swiping is on while the screen under shows, and settling once
  // the finger has let go and the transition carries it on.
  const SCREENS = [
    {
      mover: '.lyrics-panel',
      // The bar an extension gave the preview: whatever in it isn't the words.
      bar: '#page-preview > :not(.preview-sheet)',
      dimFrom: '.side-panel > * > :first-child',
      swiping: 'is-preview-swiping',
      settling: 'is-preview-settling',
      isUp: () => Boolean(window.PagePreview && window.PagePreview.isOpen()),
      // As the phone's Back button does, so whatever opened the preview
      // hears it close just as it would from there.
      close: () => window.PagePreview.close(),
    },
    {
      mover: '.side-panel',
      bar: null,
      dimFrom: null,
      swiping: 'is-side-panel-swiping',
      settling: 'is-side-panel-settling',
      isUp: () => Boolean(window.SidePanel && window.SidePanel.isOpen()),
      // As the phone's Back button does: the extension hears the side panel
      // close, and the bottom bar gives its buttons back (bottom-bar.js).
      close: () => window.SidePanel.close(),
    },
  ];

  let drag = null;
  // The last release's clean-up, until it runs. A drag that catches the
  // screen as it settles takes over from it, so it never runs under the
  // finger.
  let settleTimer = null;

  // Pure: whether a drag has gone far enough right that letting go closes.
  function isPastShare({ dx, width }) {
    return dx > width * readMotionNumber(CLOSE_TOKEN);
  }

  // Pure: whether a drag let go here closes the screen. A flick back left
  // keeps it however far it went. Short of the throw travel, nothing was
  // flicked.
  function isClosedAfterRelease({ dx, elapsedMs, width }) {
    const isFar = Math.abs(dx) >= readMotionNumber(THROW_TOKEN);
    const speed = elapsedMs > 0 && isFar ? dx / elapsedMs : 0;
    const flick = readMotionNumber(FLICK_TOKEN);
    if (speed >= flick) return true;
    if (speed <= -flick) return false;
    return isPastShare({ dx, width });
  }

  function isBusy() {
    if (window.Sidebar && window.Sidebar.isOpen()) return true;
    return Boolean(window.isCoachTourOpen && window.isCoachTourOpen());
  }

  // The screen a swipe right now goes back from: a preview over the side
  // panel, or else the side panel over the page, on a phone. Null if none.
  function screenNow() {
    if (!isMobileView()) return null;
    const main = document.querySelector(MAIN_SELECTOR);
    if (!main || !main.classList.contains(SIDE_PANEL_CLASS)) return null;
    return SCREENS.find(screen => screen.isUp()) || null;
  }

  // Whether a swipe right now is this file's. sidebar-swipe.js and
  // tab-swipe.js ask too.
  function isActive() {
    return screenNow() !== null;
  }

  // On the screen itself; a row that scrolls sideways, or a selection's
  // ends, keep their drags.
  function moverAt(target, screen) {
    const mover = target.closest && target.closest(screen.mover);
    if (!mover) return null;
    const tabs = window.TabSwipe;
    return !tabs || tabs.canSwipeFrom(target) ? mover : null;
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1 || isBusy()) return;
    const screen = screenNow();
    if (!screen) return;
    const mover = moverAt(event.target, screen);
    if (!mover) return;
    const touch = event.touches[0];
    drag = {
      screen, mover, main: document.querySelector(MAIN_SELECTOR),
      bar: screen.bar ? document.querySelector(screen.bar) : null,
      startX: touch.clientX, startY: touch.clientY, startedAt: event.timeStamp,
      isDragging: false, dx: 0,
    };
  }

  // The first moves past the slop decide: rightward, sideways enough, is
  // this drag; a scroll, or a swipe left, is left alone.
  function isDragRight(dx, dy) {
    if (!window.Swipe.isPastSlop(dx, dy)) return null;
    return dx > Math.abs(dy) * readMotionNumber(SIDEWAYS_TOKEN);
  }

  function beginDrag() {
    const { screen, main } = drag;
    drag.isDragging = true;
    drag.width = drag.mover.offsetWidth;
    clearTimeout(settleTimer);
    settleTimer = null;
    main.classList.remove(screen.settling);
    main.classList.add(screen.swiping);
    if (screen.dimFrom) startDimBelow(main, screen.dimFrom);
  }

  // The screen under shows once the class is on, so its bar can be
  // measured. That bar stays clear, as the bars in iOS do.
  function startDimBelow(main, barSelector) {
    const dim = document.querySelector(DIM_SELECTOR);
    const bar = document.querySelector(barSelector);
    if (!dim || !bar) return;
    const top = bar.getBoundingClientRect().bottom - main.getBoundingClientRect().top;
    dim.style.top = `${Math.max(0, top)}px`;
  }

  // The screen moves; its bar moves back the same, so on screen it stays.
  function placeAt({ mover, bar }, offset, width) {
    mover.style.transform = `translateX(${offset}px)`;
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
    return window.readMotionMs(SETTLE_TOKEN);
  }

  function afterSettle(run) {
    settleTimer = setTimeout(() => {
      settleTimer = null;
      run();
    }, readSettleMs());
  }

  function clearDrag({ screen, mover, main, bar }) {
    main.classList.remove(screen.swiping, screen.settling);
    mover.style.removeProperty('transform');
    if (bar) bar.style.removeProperty('transform');
    document.body.style.removeProperty(FADE_PROPERTY);
    const dim = document.querySelector(DIM_SELECTOR);
    if (dim) dim.style.removeProperty('top');
  }

  // Unless something else closed it during the slide.
  function finishClose(ended) {
    if (ended.screen.isUp()) ended.screen.close();
    clearDrag(ended);
  }

  // The screen's transition carries it on from where the finger left it.
  function settle(ended, isClosed) {
    ended.main.classList.add(ended.screen.settling);
    if (isClosed) {
      placeAt(ended, ended.width, ended.width);
      afterSettle(() => finishClose(ended));
      return;
    }
    placeAt(ended, 0, ended.width);
    afterSettle(() => clearDrag(ended));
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
