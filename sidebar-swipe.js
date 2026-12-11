// Swipes for the sliding sidebar. A drag right pulls it out, from the screen's
// left edge or from anywhere on the phone's Lyrics tab, and a drag left on it
// or its scrim pushes it back. It follows the
// finger, then sidebar.js opens or closes it from where it was let go. The
// docked sidebar is part of the page, so it takes no swipes.
(function defineSidebarSwipe() {
  'use strict';

  // An opening drag may start in the screen's first strip anywhere. Off it,
  // only on Lyrics, so the rhymes and the lists keep their own drags.
  const EDGE_PX = 20;
  const LYRICS_TAB = 'lyrics';
  // Movement before the drag picks a direction; a mostly vertical one is a
  // scroll and is left alone.
  const SLOP_PX = 10;
  // Let go past this share of the sidebar's width, it settles that way.
  const SETTLE_SHARE = 0.4;
  // A flick this fast settles in its direction however far it went.
  const FLICK_PX_PER_MS = 0.4;
  const DRAGGING_CLASS = 'sidebar-dragging';

  const sidebarEl = document.getElementById('sidebar');
  const scrimEl = document.getElementById('sidebar-scrim');

  let drag = null;

  // Pure: whether a drag has gone far enough that letting go switches the
  // sidebar, flicks aside.
  function isPastShare({ wasOpen, dx, width }) {
    const travel = wasOpen ? -dx : dx;
    return travel > width * SETTLE_SHARE;
  }

  // Pure: whether a drag let go at this point leaves the sidebar open.
  function isOpenAfterRelease({ wasOpen, dx, elapsedMs, width }) {
    const speed = elapsedMs > 0 ? dx / elapsedMs : 0;
    if (speed >= FLICK_PX_PER_MS) return true;
    if (speed <= -FLICK_PX_PER_MS) return false;
    const isPast = isPastShare({ wasOpen, dx, width });
    return wasOpen ? !isPast : isPast;
  }

  // haptics.js may be missing (an older bundle); then nothing plays.
  function feel(moment) {
    if (window.AppHaptics) window.AppHaptics[moment]();
  }

  // One tick as the drag crosses the line where letting go switches it, and
  // none again until it has backed over the line.
  function tickAtShare() {
    const isPast = isPastShare(drag);
    if (isPast && !drag.isPast) feel('tick');
    drag.isPast = isPast;
  }

  function isSwipeable() {
    const sidebar = window.Sidebar;
    if (!sidebar || sidebar.isDocked()) return false;
    // The start screen has no sidebar to pull out (hub.js).
    if (window.isHubShowing && window.isHubShowing()) return false;
    // A preview's swipe right goes back to the side panel (preview-swipe.js).
    if (window.PreviewSwipe && window.PreviewSwipe.isActive()) return false;
    // While the rhymes sheet is up, a swipe right lowers it (tab-swipe.js).
    if (!sidebar.isOpen() && isRhymesSheetUp()) return false;
    return !(window.isCoachTourOpen && window.isCoachTourOpen());
  }

  function canStartAt(touch, target) {
    if (window.Sidebar.isOpen()) {
      return sidebarEl.contains(target) || target === scrimEl;
    }
    return touch.clientX <= EDGE_PX || isOnLyrics(target);
  }

  function isRhymesSheetUp() {
    const tabs = window.TabSwipe;
    return Boolean(tabs) && tabs.currentTab() !== LYRICS_TAB;
  }

  // tab-swipe.js knows the phone's tabs and which spots keep their own drags.
  function isOnLyrics(target) {
    const tabs = window.TabSwipe;
    if (!tabs || tabs.currentTab() !== LYRICS_TAB) return false;
    return tabs.canSwipeFrom(target);
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1 || !isSwipeable()) return;
    const touch = event.touches[0];
    if (!canStartAt(touch, event.target)) return;
    drag = {
      wasOpen: window.Sidebar.isOpen(), startX: touch.clientX, startY: touch.clientY,
      startedAt: event.timeStamp, isDragging: false, dx: 0, isPast: false,
    };
  }

  // The first moves past the slop decide: sideways is a swipe, otherwise
  // the touch is the page's and this drag is dropped.
  function isSidewaysDrag(dx, dy) {
    if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return null;
    return Math.abs(dx) > Math.abs(dy);
  }

  function beginDrag() {
    drag.isDragging = true;
    drag.width = sidebarEl.offsetWidth;
    document.body.classList.add(DRAGGING_CLASS);
    sidebarEl.style.visibility = 'visible';
    scrimEl.style.visibility = 'visible';
    feel('startTicks');
  }

  // offset runs from -width (shut) to 0 (open).
  function followFinger() {
    const start = drag.wasOpen ? 0 : -drag.width;
    const offset = Math.min(0, Math.max(-drag.width, start + drag.dx));
    sidebarEl.style.transform = `translateX(${offset}px)`;
    scrimEl.style.opacity = String(1 + offset / drag.width);
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    drag.dx = touch.clientX - drag.startX;
    if (!drag.isDragging) {
      const isSideways = isSidewaysDrag(drag.dx, touch.clientY - drag.startY);
      if (isSideways === null) return;
      // A shut sidebar only opens rightward; a drag left is tab-swipe.js's.
      if (!isSideways || (!drag.wasOpen && drag.dx < 0)) {
        drag = null;
        return;
      }
      beginDrag();
    }
    event.preventDefault();
    followFinger();
    tickAtShare();
  }

  // The inline styles go in the same frame the class settles, so the
  // sidebar's own transition carries it on from where the finger left it.
  function settle(isOpen) {
    feel('endTicks');
    document.body.classList.remove(DRAGGING_CLASS);
    for (const el of [sidebarEl, scrimEl]) {
      el.style.removeProperty('transform');
      el.style.removeProperty('opacity');
      el.style.removeProperty('visibility');
    }
    if (isOpen) window.Sidebar.show();
    else window.Sidebar.hide();
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended || !ended.isDragging) return;
    settle(isOpenAfterRelease({
      wasOpen: ended.wasOpen, dx: ended.dx,
      elapsedMs: event.timeStamp - ended.startedAt, width: ended.width,
    }));
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && ended.isDragging) settle(ended.wasOpen);
  }

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  // Not passive: a sideways drag must stop the page scrolling under it.
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd);
  document.addEventListener('touchcancel', onTouchCancel);

  window.SidebarSwipe = { isOpenAfterRelease, isPastShare };
})();
