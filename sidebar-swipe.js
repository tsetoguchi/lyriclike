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
  // Movement before the drag picks a direction; a mostly vertical one is a
  // scroll and is left alone. The sidebar moves from where it is crossed, so
  // it never jumps to catch up.
  const SLOP_TOKEN = '--touch-slop';
  // Let go slowly, the sidebar leaves the end it started at only past this
  // share of the way to the other (tokens.css says why it isn't half).
  const LEAVE_TOKEN = '--sidebar-leave-share';
  // The spring and the finger's speed are spring.js's, shared with the
  // rhymes' swipe (tab-swipe.js) so the two feel alike.
  const {
    releaseVelocity, isFlick, restingEnd, rubberBand, springAt, springPath,
  } = window.Spring;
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

  // Pure: whether a sidebar let go here at this speed settles open. Thrown,
  // it goes the way it was thrown. Let go slowly, it leaves the end it
  // started at (wasOpen) only past the leave share; caught in motion, with no
  // end to start from, it rests at the nearer one.
  function isOpenAfterRelease({ offset: from, velocity, width: span, wasOpen = null }) {
    if (wasOpen === null || isFlick(velocity)) return restingEnd({ from, velocity, ends: [-span, 0] }) === 0;
    const shown = 1 + from / span;
    const leave = readMotionNumber(LEAVE_TOKEN);
    return wasOpen ? shown > 1 - leave : shown >= leave;
  }

  // Pure: whether the sidebar is on the far side of its middle from the end
  // it started nearer, where letting go of it still would switch it.
  function isPastMiddle({ wasOpen, offset: at, width: span }) {
    const isOpenSide = at > -span / 2;
    return wasOpen ? !isOpenSide : isOpenSide;
  }

  // motion.js may be missing (an older bundle); then motion is full.
  function isMotionCalm() {
    return typeof isMotionReduced === 'function' && isMotionReduced();
  }

  // haptics.js may be missing (an older bundle); then nothing plays.
  function feel(moment) {
    if (window.AppHaptics) window.AppHaptics[moment]();
  }

  // One tick as the drag crosses the middle, and none again until it has
  // backed over it.
  function tickAtMiddle() {
    const isPast = isPastMiddle({ wasOpen: drag.wasOpen, offset, width });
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
    return at > 0 ? (isMotionCalm() ? 0 : rubberBand(at, width)) : Math.max(-width, at);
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
      startX: touch.clientX, startY: touch.clientY,
      startOffset: offset, anchorX: 0, isDragging: false, isPast: false, samples: [],
    };
  }

  // The first moves past the slop decide: sideways is a swipe, otherwise
  // the touch is the page's and this drag is dropped.
  function isSidewaysDrag(dx, dy) {
    const slop = readMotionNumber(SLOP_TOKEN);
    if (Math.abs(dx) < slop && Math.abs(dy) < slop) return null;
    return Math.abs(dx) > Math.abs(dy);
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
    feel('startTicks');
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    if (!drag.isDragging) {
      const dx = touch.clientX - drag.startX;
      const isSideways = isSidewaysDrag(dx, touch.clientY - drag.startY);
      if (isSideways === null) return;
      // A shut sidebar only opens rightward; a drag left is tab-swipe.js's.
      // One caught in motion goes either way, and dropped it settles.
      if (!isSideways || (!drag.isCaught && !drag.wasOpen && dx < 0)) {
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
    drag.samples.push({ x: touch.clientX, t: event.timeStamp });
    offset = drag.startOffset + touch.clientX - drag.anchorX;
    paint(offset);
    tickAtMiddle();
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

  // Opened or shut by a tap, sidebar.js has already flipped its state; the
  // spring carries it there from where it is, mid-spring or at the other
  // end. Turned around mid-spring it keeps the speed it had, as iOS does:
  // starting again from still, quick taps jerked it to a stop each time. Calmed motion keeps sidebar.js's plain slide, and so does the
  // first placing as the page loads, before it may animate at all.
  function springToTap() {
    if (isFinishing || drag || window.Sidebar.isDocked()) return;
    const isMoving = Boolean(spring);
    const canAnimate = document.body.classList.contains('sidebar-animate') && !isMotionCalm();
    if (!canAnimate) {
      if (!isMoving) return;
      stopSpring();
      clearInlineMotion();
      return;
    }
    const isOpen = window.Sidebar.isOpen();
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
    scrimEl.style.pointerEvents = isOpen ? 'auto' : 'none';
    // A spring with nowhere to go rests at once, before start() returns.
    let moving = null;
    let hasRested = false;
    moving = window.Spring.start({
      from: offset, to: isOpen ? 0 : -width, velocity, layers,
      onRest: () => {
        hasRested = true;
        if (!moving || spring === moving) finish(isOpen, isFromTap);
      },
    });
    if (!hasRested) spring = moving;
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
    const touch = event.changedTouches[0];
    const samples = [...ended.samples, { x: touch.clientX, t: event.timeStamp }];
    const velocity = releaseVelocity(samples, event.timeStamp);
    feel('endTicks');
    const wasOpen = ended.isCaught ? null : ended.wasOpen;
    settle(isOpenAfterRelease({ offset, velocity, width, wasOpen }), velocity);
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && (ended.isDragging || (ended.isCaught && !ended.isCatchPending))) {
      settle(ended.wasOpen, 0);
    }
  }

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  // Not passive: a sideways drag must stop the page scrolling under it.
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd);
  document.addEventListener('touchcancel', onTouchCancel);
  document.addEventListener('sidebar-change', springToTap);

  window.SidebarSwipe = {
    releaseVelocity, isOpenAfterRelease, rubberBand, springAt, springPath,
    isPastMiddle, isShutting,
  };
})();
