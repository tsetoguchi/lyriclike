// Swipes for the sliding sidebar. A drag right pulls it out, from the screen's
// left edge or from anywhere on the phone's Lyrics tab, and a drag left on it
// or its scrim pushes it back. It follows the finger, and let go it springs
// to whichever end the finger was throwing it toward, starting at the
// finger's own speed, like iOS's edge swipe. Grabbed while it still moves, it
// stops under the finger. sidebar.js only learns the end it came to rest at.
// Opened or shut by a tap (a button, the scrim, a page picked), it moves on
// the same spring, so a tap and a swipe feel alike.
// The docked sidebar is part of the page, so it takes no swipes.
(function defineSidebarSwipe() {
  'use strict';

  // An opening drag may start in the screen's edge strip anywhere. Off it,
  // only on Lyrics, so the rhymes and the lists keep their own drags.
  const EDGE_TOKEN = '--touch-edge';
  const LYRICS_TAB = 'lyrics';
  // Let go slowly, the sidebar leaves the end it started at only past this
  // share of the way to the other (tokens.css says why it isn't half).
  const LEAVE_TOKEN = '--sidebar-leave-share';
  // How many times more across than down a drag must start to be the
  // sidebar's, as for every swipe, and how far a finger that started off the
  // edge strip must go before letting go opens it (tokens.css).
  const SIDEWAYS_TOKEN = '--swipe-sideways';
  const MIDDLE_TOKEN = '--sidebar-middle-travel';
  // The spring is spring.js's and the finger's side swipe.js's, shared with
  // the rhymes' swipe (tab-swipe.js) so the two feel alike.
  const { isFlick, countedSpeed, restingEnd, rubberBand } = window.Spring;
  const DRAGGING_CLASS = 'sidebar-dragging';

  const sidebarEl = document.getElementById('sidebar');
  const scrimEl = document.getElementById('sidebar-scrim');

  // The touch on the sidebar, if any.
  let drag = null;
  // The spring carrying it after a release, if it is still moving.
  let spring = null;
  // While finish() tells sidebar.js the end, its own change is not a tap's.
  let isFinishing = false;
  // Where the sidebar is, from -width (shut) to 0 (open), and past 0 while
  // stretched. Meaningful only while a drag or the spring holds it.
  let offset = 0;
  let width = 0;
  // The end it rests at, or the spring carries it to: true open, false shut.
  // sidebar.js says 'sidebar-change' whenever it is told to open or shut,
  // even to where it already is (opening a page closes it), so this is how a
  // tap's spring knows whether there is anywhere to go.
  let isEndOpen = window.Sidebar.isOpen();

  // Pure: whether a sidebar let go here at this speed settles open. Thrown,
  // it goes the way it was thrown. Let go slowly, it leaves the end it
  // started at (wasOpen) only past the leave share; caught in motion, with no
  // end to start from, it rests at the nearer one. travel is how far the
  // finger went sideways: short of the throw travel a let-go is no throw
  // (spring.js), and a shut sidebar pulled from off the edge strip
  // (isFromEdge false) opens only past the middle travel.
  function isOpenAfterRelease({
    offset: from, velocity, width: span, wasOpen = null, travel = Infinity, isFromEdge = true,
  }) {
    if (wasOpen === false && !isFromEdge && Math.abs(travel) < readMotionNumber(MIDDLE_TOKEN)) return false;
    const counted = countedSpeed(velocity, travel);
    if (wasOpen === null || isFlick(counted)) return restingEnd({ from, velocity: counted, ends: [-span, 0] }) === 0;
    const shown = 1 + from / span;
    const leave = readMotionNumber(LEAVE_TOKEN);
    return wasOpen ? shown > 1 - leave : shown >= leave;
  }

  function isSwipeable() {
    const sidebar = window.Sidebar;
    if (!sidebar || sidebar.isDocked()) return false;
    // The start screen has no sidebar to pull out (hub.js).
    if (window.isHubShowing && window.isHubShowing()) return false;
    // On a preview or a side panel, a swipe right goes back a screen (preview-swipe.js).
    if (window.PreviewSwipe && window.PreviewSwipe.isActive()) return false;
    // On a page with a back arrow, a swipe right goes back (page-swipe.js).
    if (window.PageSwipe && window.PageSwipe.isActive()) return false;
    // On the rhymes, a swipe right goes back to the lyrics (tab-swipe.js),
    // and so does one while they still move, before the tab has switched.
    if (!sidebar.isOpen() && !spring && (isOnRhymes() || isTabMoving())) return false;
    return !(window.isCoachTourOpen && window.isCoachTourOpen());
  }

  function canStartAt(touch, target) {
    const isOnSidebar = sidebarEl.contains(target) || target === scrimEl;
    // Still moving, it can be caught wherever it shows, or at the edge.
    // Heading shut, only the sidebar itself catches: the scrim is going.
    if (isShutting()) return sidebarEl.contains(target) || touch.clientX <= readMotionNumber(EDGE_TOKEN);
    if (spring) return isOnSidebar || touch.clientX <= readMotionNumber(EDGE_TOKEN);
    if (window.Sidebar.isOpen()) return isOnSidebar;
    return touch.clientX <= readMotionNumber(EDGE_TOKEN) || isOnLyrics(target);
  }

  function isTabMoving() {
    const tabs = window.TabSwipe;
    return Boolean(tabs && tabs.isMoving && tabs.isMoving());
  }

  function isOnRhymes() {
    const tabs = window.TabSwipe;
    return Boolean(tabs) && tabs.currentTab() !== LYRICS_TAB;
  }

  // tab-swipe.js knows the phone's tabs and which spots keep their own drags.
  function isOnLyrics(target) {
    const tabs = window.TabSwipe;
    if (!tabs || tabs.currentTab() !== LYRICS_TAB) return false;
    return tabs.canSwipeFrom(target);
  }

  // The stretch shows past fully open, unless motion is calmed; past shut it
  // is simply off screen. The scrim darkens as far as the sidebar is out.
  function shownAt(at) {
    return at > 0 ? (isMotionReduced() ? 0 : rubberBand(at, width)) : Math.max(-width, at);
  }

  function scrimOpacityAt(shown) {
    return String(Math.min(1, Math.max(0, 1 + shown / width)));
  }

  // What the spring moves: the sidebar, and the scrim's shade with it.
  const layers = [
    { el: sidebarEl, frameAt: at => ({ transform: `translateX(${shownAt(at)}px)` }) },
    { el: scrimEl, frameAt: at => ({ opacity: scrimOpacityAt(shownAt(at)) }) },
  ];

  function paint(at) {
    window.Spring.paintLayers(layers, at);
  }

  // Stops the spring where it is, held there by the inline style.
  function stopSpring() {
    if (!spring) return;
    offset = spring.stop();
    spring = null;
  }

  // Heading shut, the sidebar is out of the way: the scrim lets touches
  // through to the page, so a drag left right after reaches the rhymes
  // (tab-swipe.js) instead of nudging a sidebar that is already going.
  function isShutting() {
    return Boolean(spring) && spring.to < 0;
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1 || !isSwipeable()) return;
    const touch = event.touches[0];
    if (!canStartAt(touch, event.target)) return;
    const isCaught = Boolean(spring);
    // Off the sidebar and the edge (on the scrim), a touch while it moves is
    // most often a tap sending it back, which sidebar.js turns into a spring
    // (springToTap). It grabs the sidebar only once it drags: held at the
    // touch, each quick tap froze it until the finger lifted.
    const isCatchPending = isCaught && !sidebarEl.contains(event.target) && touch.clientX > readMotionNumber(EDGE_TOKEN);
    if (isCaught && !isCatchPending) {
      stopSpring();
      scrimEl.style.pointerEvents = 'auto';
    }
    if (isCatchPending) offset = spring.offsetNow();
    if (!isCaught) {
      width = sidebarEl.offsetWidth;
      offset = window.Sidebar.isOpen() ? 0 : -width;
    }
    drag = {
      wasOpen: offset > -width / 2, isCaught, isCatchPending,
      isFromEdge: touch.clientX <= readMotionNumber(EDGE_TOKEN),
      startedAt: event.timeStamp, startX: touch.clientX, startY: touch.clientY,
      startOffset: offset, anchorX: 0, isDragging: false, samples: [],
    };
  }

  // The first moves past the slop decide: sideways enough is a swipe,
  // otherwise the touch is the page's and this drag is dropped. One caught
  // in motion needs only more across than down. The sidebar moves from where
  // the slop is crossed, so it never jumps to catch up.
  function isSidewaysDrag(dx, dy, isCaught) {
    if (!window.Swipe.isPastSlop(dx, dy)) return null;
    return Math.abs(dx) > Math.abs(dy) * (isCaught ? 1 : readMotionNumber(SIDEWAYS_TOKEN));
  }

  // Off the edge strip a shut sidebar opens only from the lyrics, and a
  // finger held still there first is moving the cursor.
  function isMovingCursor(event) {
    if (drag.isCaught || drag.wasOpen || drag.isFromEdge) return false;
    return window.Swipe.isAfterHold(drag.startedAt, event.timeStamp);
  }

  function beginDrag(anchorX) {
    drag.isDragging = true;
    drag.anchorX = anchorX;
    if (drag.isCaught) return;
    document.body.classList.add(DRAGGING_CLASS);
    sidebarEl.style.visibility = 'visible';
    scrimEl.style.visibility = 'visible';
    // Out and moving, the scrim catches touches (the shut style lets them by).
    scrimEl.style.pointerEvents = 'auto';
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    if (!drag.isDragging) {
      const dx = touch.clientX - drag.startX;
      const isSideways = isSidewaysDrag(dx, touch.clientY - drag.startY, drag.isCaught);
      if (isSideways === null) return;
      // A shut sidebar only opens rightward; a drag left is tab-swipe.js's.
      // One caught in motion goes either way, and dropped it settles.
      if (!isSideways || (!drag.isCaught && !drag.wasOpen && dx < 0) || isMovingCursor(event)) {
        const dropped = drag;
        drag = null;
        if (dropped.isCaught && !dropped.isCatchPending) {
          settle(isOpenAfterRelease({ offset, velocity: 0, width }), 0);
        }
        return;
      }
      if (drag.isCatchPending) {
        stopSpring();
        scrimEl.style.pointerEvents = 'auto';
        drag.startOffset = offset;
        drag.isCatchPending = false;
      }
      beginDrag(touch.clientX);
    }
    event.preventDefault();
    window.Swipe.addSample(drag.samples, touch, event.timeStamp);
    offset = drag.startOffset + touch.clientX - drag.anchorX;
    paint(offset);
  }

  function clearInlineMotion() {
    for (const el of [sidebarEl, scrimEl]) {
      el.style.removeProperty('transform');
      el.style.removeProperty('opacity');
      el.style.removeProperty('visibility');
    }
    scrimEl.style.pointerEvents = '';
    document.body.classList.remove(DRAGGING_CLASS);
  }

  // Once at rest, sidebar.js takes over: it is told the end in the same frame
  // the inline styles go, and with no transitions on, nothing moves.
  function finish(isOpen, isFromTap) {
    const resting = spring;
    spring = null;
    // After a tap, sidebar.js is already there.
    isFinishing = true;
    if (!isFromTap) {
      if (isOpen) window.Sidebar.show();
      else window.Sidebar.hide();
    }
    isFinishing = false;
    clearInlineMotion();
    if (resting) resting.release();
  }

  // Opened or shut by a tap, sidebar.js has already set its state; if that
  // is somewhere new, the spring carries it there from where it is,
  // mid-spring or at the other end. Turned around mid-spring it keeps the
  // speed it had, as iOS does: starting again from still, quick taps jerked
  // it to a stop each time. Calmed motion keeps sidebar.js's plain slide,
  // and so does the first placing as the page loads, before it may animate
  // at all.
  function springToTap() {
    if (isFinishing || drag) return;
    const isOpen = window.Sidebar.isOpen();
    const wasEndOpen = isEndOpen;
    isEndOpen = isOpen;
    if (window.Sidebar.isDocked()) return;
    const isMoving = Boolean(spring);
    // Told to go where it already rests, nothing moves. Sprung from the
    // other end anyway, it flashed open and shut over a screen sliding in.
    // While a swipe's spring still carries it, sidebar.js hasn't learned
    // that end yet, so a close then still turns it.
    if (!isMoving && isOpen === wasEndOpen) return;
    const canAnimate = document.body.classList.contains('sidebar-animate') && !isMotionReduced();
    if (!canAnimate) {
      if (!isMoving) return;
      stopSpring();
      clearInlineMotion();
      return;
    }
    let velocity = 0;
    if (isMoving) {
      velocity = spring.velocityNow();
      stopSpring();
    } else {
      width = sidebarEl.offsetWidth;
      offset = isOpen ? -width : 0;
    }
    document.body.classList.add(DRAGGING_CLASS);
    sidebarEl.style.visibility = 'visible';
    scrimEl.style.visibility = 'visible';
    paint(offset);
    settle(isOpen, velocity, true);
  }

  // spring.js carries it on from the finger, at the finger's speed.
  function settle(isOpen, velocity, isFromTap = false) {
    isEndOpen = isOpen;
    scrimEl.style.pointerEvents = isOpen ? 'auto' : 'none';
    spring = window.Spring.start({
      from: offset, to: isOpen ? 0 : -width, velocity, layers,
      onRest: rested => {
        if (spring === rested) finish(isOpen, isFromTap);
      },
    });
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended) return;
    // A tap on a sidebar caught in motion lets it settle from there.
    if (!ended.isDragging) {
      if (ended.isCaught && !ended.isCatchPending) {
        settle(isOpenAfterRelease({ offset, velocity: 0, width }), 0);
      }
      return;
    }
    const velocity = window.Swipe.releaseSpeed(ended.samples, event);
    const wasOpen = ended.isCaught ? null : ended.wasOpen;
    const travel = window.Swipe.travelAt(ended, event);
    settle(isOpenAfterRelease({ offset, velocity, width, wasOpen, travel, isFromEdge: ended.isFromEdge }), velocity);
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && (ended.isDragging || (ended.isCaught && !ended.isCatchPending))) {
      settle(ended.wasOpen, 0);
    }
  }

  window.Swipe.listen({ start: onTouchStart, move: onTouchMove, end: onTouchEnd, cancel: onTouchCancel });
  document.addEventListener('sidebar-change', springToTap);

  window.SidebarSwipe = {
    isOpenAfterRelease, isShutting,
  };
})();
