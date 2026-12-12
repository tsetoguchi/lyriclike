// Swipes for the sliding sidebar. A drag right pulls it out, from the screen's
// left edge or from anywhere on the phone's Lyrics tab, and a drag left on it
// or its scrim pushes it back. It follows the finger, and let go it springs
// to whichever end the finger was throwing it toward, starting at the
// finger's own speed, like iOS's edge swipe. Grabbed while it still moves, it
// stops under the finger. sidebar.js only learns the end it came to rest at.
// The docked sidebar is part of the page, so it takes no swipes.
(function defineSidebarSwipe() {
  'use strict';

  // An opening drag may start in the screen's first strip anywhere. Off it,
  // only on Lyrics, so the rhymes and the lists keep their own drags.
  const EDGE_PX = 20;
  const LYRICS_TAB = 'lyrics';
  // Movement before the drag picks a direction; a mostly vertical one is a
  // scroll and is left alone. The sidebar moves from where it is crossed, so
  // it never jumps to catch up.
  const SLOP_PX = 10;
  // The finger's speed at release is read from its last moves only: a slow
  // drag ending in a flick is a flick, and a fast one that stopped is still.
  const VELOCITY_WINDOW_MS = 100;
  // UIScrollView's normal braking, a share of speed kept each millisecond.
  // Let go, the sidebar settles at whichever end is nearer where it would
  // coast to.
  const DECELERATION_RATE = 0.998;
  // The settling spring is critically damped, so it never bounces, and takes
  // about this long to swing most of the way.
  const SPRING_RESPONSE_MS = 350;
  const SPRING_STIFFNESS = (2 * Math.PI) / SPRING_RESPONSE_MS;
  // Close enough to call it resting, in px and px per ms.
  const REST_PX = 0.5;
  const REST_PX_PER_MS = 0.02;
  // Let go, the spring is handed to the compositor as keyframes this far
  // apart (one per frame at 120 a second), so a busy page can't freeze it.
  // Played by script one frame at a time, a task of a few frames on the main
  // thread held it still and then it jumped to catch up.
  const KEYFRAME_STEP_MS = 1000 / 120;
  // A spring longer than this is cut off at its target.
  const MAX_SPRING_MS = 2000;
  // UIScrollView's rubber band: pulled past fully open, it gives less and less.
  const RUBBER_BAND = 0.55;
  const DRAGGING_CLASS = 'sidebar-dragging';

  const sidebarEl = document.getElementById('sidebar');
  const scrimEl = document.getElementById('sidebar-scrim');

  // The touch on the sidebar, if any.
  let drag = null;
  // The spring carrying it after a release, if it is still moving.
  let spring = null;
  // Where the sidebar is, from -width (shut) to 0 (open), and past 0 while
  // stretched. Meaningful only while a drag or the spring holds it.
  let offset = 0;
  let width = 0;

  // Pure: the finger's speed in px per ms as it let go at endTime, a straight
  // line fitted through the samples ({ x, t }) of the last moments. A finger
  // that stopped first has no samples left in the window, so no speed.
  function releaseVelocity(samples, endTime) {
    const recent = samples.filter(sample => sample.t >= endTime - VELOCITY_WINDOW_MS);
    if (recent.length < 2) return 0;
    const meanT = recent.reduce((sum, sample) => sum + sample.t, 0) / recent.length;
    const meanX = recent.reduce((sum, sample) => sum + sample.x, 0) / recent.length;
    let spread = 0;
    let together = 0;
    for (const sample of recent) {
      spread += (sample.t - meanT) ** 2;
      together += (sample.t - meanT) * (sample.x - meanX);
    }
    return spread > 0 ? together / spread : 0;
  }

  // Pure: where the sidebar would coast to from here at this speed.
  function projectedOffset(from, velocity) {
    return from + (velocity * DECELERATION_RATE) / (1 - DECELERATION_RATE);
  }

  // Pure: whether a sidebar let go here at this speed settles open.
  function isOpenAfterRelease({ offset: from, velocity, width: span }) {
    return projectedOffset(from, velocity) > -span / 2;
  }

  // Pure: how far a pull of `over` past fully open shows.
  function rubberBand(over, span) {
    return (1 - 1 / ((over * RUBBER_BAND) / span + 1)) * span;
  }

  // Pure: the spring's place and speed elapsedMs after leaving `from` at
  // `velocity` for `to`. At 0 it is exactly where and as fast as the finger.
  function springAt({ from, to, velocity, elapsedMs }) {
    const t = Math.max(0, elapsedMs);
    const start = from - to;
    const pull = velocity + SPRING_STIFFNESS * start;
    const decay = Math.exp(-SPRING_STIFFNESS * t);
    return {
      offset: to + (start + pull * t) * decay,
      velocity: (velocity - SPRING_STIFFNESS * pull * t) * decay,
    };
  }

  function isSpringResting(moving, to) {
    return Math.abs(moving.offset - to) < REST_PX && Math.abs(moving.velocity) < REST_PX_PER_MS;
  }

  // Pure: the spring's offsets every stepMs from its start to rest, the last
  // one exactly its target.
  function springPath({ from, to, velocity, stepMs = KEYFRAME_STEP_MS }) {
    const path = [];
    for (let t = 0; t < MAX_SPRING_MS; t += stepMs) {
      const moving = springAt({ from, to, velocity, elapsedMs: t });
      if (isSpringResting(moving, to)) break;
      path.push(moving.offset);
    }
    path.push(to);
    return path;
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
    // On the rhymes, a swipe right goes back to the lyrics (tab-swipe.js).
    if (!sidebar.isOpen() && !spring && isOnRhymes()) return false;
    return !(window.isCoachTourOpen && window.isCoachTourOpen());
  }

  function canStartAt(touch, target) {
    const isOnSidebar = sidebarEl.contains(target) || target === scrimEl;
    // Still moving, it can be caught wherever it shows, or at the edge.
    if (spring) return isOnSidebar || touch.clientX <= EDGE_PX;
    if (window.Sidebar.isOpen()) return isOnSidebar;
    return touch.clientX <= EDGE_PX || isOnLyrics(target);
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

  function paint(at) {
    const shown = shownAt(at);
    sidebarEl.style.transform = `translateX(${shown}px)`;
    scrimEl.style.opacity = scrimOpacityAt(shown);
  }

  // Where the spring has carried it by now. On the compositor, its own clock
  // says how far along it is; the inline style already holds the end.
  function springOffsetNow() {
    if (!spring.slides) return offset;
    const elapsedMs = Number(spring.slides[0].currentTime) || 0;
    return springAt({ ...spring, elapsedMs }).offset;
  }

  // Stops the spring where it is, held there by the inline style. Safari
  // starts a CSS slide from the style it last worked out, not from where the
  // compositor had the sidebar, so it is made to work out this spot now:
  // else a scrim tap mid-spring slid it from the spring's end.
  function stopSpring() {
    if (!spring) return;
    cancelAnimationFrame(spring.frame);
    if (spring.slides) {
      offset = springOffsetNow();
      paint(offset);
      for (const slide of spring.slides) slide.cancel();
      getComputedStyle(sidebarEl).transform;
      getComputedStyle(scrimEl).opacity;
    }
    spring = null;
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1 || !isSwipeable()) return;
    const touch = event.touches[0];
    if (!canStartAt(touch, event.target)) return;
    const isCaught = Boolean(spring);
    stopSpring();
    if (!isCaught) {
      width = sidebarEl.offsetWidth;
      offset = window.Sidebar.isOpen() ? 0 : -width;
    }
    drag = {
      wasOpen: offset > -width / 2, isCaught, startX: touch.clientX, startY: touch.clientY,
      startOffset: offset, anchorX: 0, isDragging: false, isPast: false, samples: [],
    };
  }

  // The first moves past the slop decide: sideways is a swipe, otherwise
  // the touch is the page's and this drag is dropped.
  function isSidewaysDrag(dx, dy) {
    if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return null;
    return Math.abs(dx) > Math.abs(dy);
  }

  function beginDrag(anchorX) {
    drag.isDragging = true;
    drag.anchorX = anchorX;
    if (drag.isCaught) return;
    document.body.classList.add(DRAGGING_CLASS);
    sidebarEl.style.visibility = 'visible';
    scrimEl.style.visibility = 'visible';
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
        if (dropped.isCaught) settle(isOpenAfterRelease({ offset, velocity: 0, width }), 0);
        return;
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
    document.body.classList.remove(DRAGGING_CLASS);
  }

  // Once at rest, sidebar.js takes over: it is told the end in the same frame
  // the inline styles go, and with no transitions on, nothing moves.
  function finish(isOpen) {
    const slides = spring && spring.slides;
    spring = null;
    if (isOpen) window.Sidebar.show();
    else window.Sidebar.hide();
    clearInlineMotion();
    if (slides) for (const slide of slides) slide.cancel();
  }

  // Opened or shut some other way mid-spring (a tap on the scrim, a button),
  // the sidebar's own transition carries it on from where the spring left it.
  function yieldToSidebar() {
    if (!spring || drag) return;
    stopSpring();
    clearInlineMotion();
  }

  function settle(isOpen, velocity) {
    spring = {
      from: offset, to: isOpen ? 0 : -width, velocity, isOpen,
      startedAt: performance.now(), frame: 0, slides: null,
    };
    if (typeof sidebarEl.animate === 'function') playOnCompositor(spring);
    else spring.frame = requestAnimationFrame(stepSpring);
  }

  // The whole spring at once, as keyframes the compositor plays on its own,
  // the way iOS hands a released swipe to Core Animation. The keyframes are
  // the spring's own curve, so no easing is named: the default runs straight
  // between them, and this close together that is the curve.
  function playOnCompositor(moving) {
    const path = springPath(moving);
    if (path.length < 2) {
      finish(moving.isOpen);
      return;
    }
    const shown = path.map(shownAt);
    const timing = { duration: (path.length - 1) * KEYFRAME_STEP_MS, fill: 'forwards' };
    moving.slides = [
      sidebarEl.animate(shown.map(x => ({ transform: `translateX(${x}px)` })), timing),
      scrimEl.animate(shown.map(x => ({ opacity: scrimOpacityAt(x) })), timing),
    ];
    // Underneath, its own style waits at the end. Safari starts sidebar.js's
    // slide from that style, not from where the compositor had it, so left at
    // the release spot it snapped back there as the spring ended.
    paint(moving.to);
    moving.slides[0].finished.then(() => {
      if (spring === moving) finish(moving.isOpen);
    }, () => {});
  }

  function stepSpring(now) {
    const moving = springAt({ ...spring, elapsedMs: now - spring.startedAt });
    if (isSpringResting(moving, spring.to)) {
      finish(spring.isOpen);
      return;
    }
    offset = moving.offset;
    paint(offset);
    spring.frame = requestAnimationFrame(stepSpring);
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended) return;
    // A tap on a sidebar caught in motion lets it settle from there.
    if (!ended.isDragging) {
      if (ended.isCaught) settle(isOpenAfterRelease({ offset, velocity: 0, width }), 0);
      return;
    }
    const touch = event.changedTouches[0];
    const samples = [...ended.samples, { x: touch.clientX, t: event.timeStamp }];
    const velocity = releaseVelocity(samples, event.timeStamp);
    feel('endTicks');
    settle(isOpenAfterRelease({ offset, velocity, width }), velocity);
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && (ended.isDragging || ended.isCaught)) settle(ended.wasOpen, 0);
  }

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  // Not passive: a sideways drag must stop the page scrolling under it.
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd);
  document.addEventListener('touchcancel', onTouchCancel);
  document.addEventListener('sidebar-change', yieldToSidebar);

  window.SidebarSwipe = {
    releaseVelocity, projectedOffset, isOpenAfterRelease, rubberBand, springAt, springPath,
    isPastMiddle,
  };
})();
