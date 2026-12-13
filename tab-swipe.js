// Swipes between the phone's lyrics and rhymes, the way iOS's own screens
// slide: a drag left on the lyrics brings the rhymes in from the right edge
// under the finger, and a drag right on the rhymes takes them back off, from
// anywhere, the screen's left edge too. The lyrics move a little the same way
// underneath. Let go, the rhymes spring to whichever end the finger was
// throwing them toward, at the finger's own speed, on the same spring as the
// sidebar (spring.js). Grabbed while they still move, they stop under the
// finger. app.js's switchMobileTab makes the switch once they rest, as the
// rhymes chip would. On the lyrics, a swipe right, and any from the left
// edge, belong to the sidebar (sidebar-swipe.js).
(function defineTabSwipe() {
  'use strict';

  const LYRICS_TAB = 'lyrics';
  const RHYMES_TAB = 'rhymes';
  const PHONE_QUERY = '(max-width: 768px)';
  // The same edge strip and slop as sidebar-swipe.js. A drag is sideways
  // past the sideways ratio, and the screen under the rhymes shifts by the
  // under shift (tokens.css).
  const EDGE_TOKEN = '--touch-edge';
  const SLOP_TOKEN = '--touch-slop';
  const SIDEWAYS_TOKEN = '--swipe-sideways';
  const UNDER_SHIFT_TOKEN = '--rhymes-under-shift';
  // On .main and <body> while a finger drags or the spring runs: both
  // screens show, stacked.
  const SWIPING_CLASS = 'is-tab-swiping';
  // The fade a panel plays when it shows (styles.css). After a slide it has
  // already been seen, so it is skipped.
  const ARRIVE_ANIMATION = 'page-settle';

  const mainEl = document.querySelector('.main');

  // The touch, if any.
  let drag = null;
  // The spring carrying the rhymes after a release, if still moving.
  let spring = null;
  // What moves, while a drag or the spring holds it.
  let scene = null;
  // The rhymes' left edge: 0 fully open, scene.width fully off.
  let left = 0;

  // Held by a finger or springing: the tab switches only once they rest, so
  // till then currentTab() still names the one they are leaving.
  function isMoving() {
    return Boolean(scene);
  }

  function currentTab() {
    return mainEl.classList.contains('show-rhymes') ? RHYMES_TAB : LYRICS_TAB;
  }

  // -1 on the lyrics (a drag left opens), +1 on the rhymes (a drag right goes back).
  function towardOther(tab) {
    return tab === LYRICS_TAB ? -1 : 1;
  }

  // Pure: whether the first moves are this tab's swipe. True, false (a scroll
  // or the other way, left alone), or null while too small to tell.
  function isTabDrag({ tab, dx, dy }) {
    const slop = readMotionNumber(SLOP_TOKEN);
    if (Math.abs(dx) < slop && Math.abs(dy) < slop) return null;
    if (Math.abs(dx) < Math.abs(dy) * readMotionNumber(SIDEWAYS_TOKEN)) return false;
    return dx * towardOther(tab) > 0;
  }

  // Pure: which tab a drag let go here comes to rest on. leftAt is the
  // rhymes' left edge, velocity the finger's in px per ms; as with the
  // sidebar, a flick goes the way it was thrown, a slow let-go to the nearer end.
  function tabAfterRelease({ leftAt, velocity, width }) {
    const end = window.Spring.restingEnd({ from: leftAt, velocity, ends: [0, width] });
    return end === 0 ? RHYMES_TAB : LYRICS_TAB;
  }

  // The sidebar heading shut is out of the way (sidebar-swipe.js lets its
  // scrim's touches through), so a drag left right after reaches the rhymes.
  function isSidebarInTheWay() {
    if (!window.Sidebar || !window.Sidebar.isOpen()) return false;
    return !(window.SidebarSwipe && window.SidebarSwipe.isShutting && window.SidebarSwipe.isShutting());
  }

  function isBusy() {
    if (isSidebarInTheWay()) return true;
    // The tabs are out of sight under a preview or a side panel; a preview
    // has its own swipe.
    if (window.PreviewSwipe && window.PreviewSwipe.isActive()) return true;
    if (mainEl.classList.contains('has-side-panel')) return true;
    return Boolean(window.isCoachTourOpen && window.isCoachTourOpen());
  }

  // A drag there scrolls that row, or moves the ends of a selection.
  function isInSidewaysScroller(target) {
    for (let el = target; el && el !== mainEl; el = el.parentElement) {
      const isWider = el.scrollWidth > el.clientWidth + 1;
      if (isWider && getComputedStyle(el).overflowX !== 'hidden') return true;
    }
    return false;
  }

  function hasTextSelected() {
    const textarea = document.getElementById('lyrics');
    return Boolean(textarea) && textarea.selectionStart !== textarea.selectionEnd;
  }

  // Whether a sideways swipe from here is the page's to take, on a phone.
  function canSwipeFrom(target) {
    if (!window.matchMedia(PHONE_QUERY).matches || !mainEl.contains(target)) return false;
    return !isInSidewaysScroller(target) && !hasTextSelected();
  }

  // Still moving, the rhymes can be caught anywhere. The left edge is the
  // sidebar's, except on the rhymes: there a swipe right from it goes back
  // to the lyrics and the sidebar waits.
  function canStartAt(touch, target) {
    if (spring) return mainEl.contains(target);
    if (isBusy()) return false;
    if (touch.clientX <= readMotionNumber(EDGE_TOKEN) && currentTab() !== RHYMES_TAB) return false;
    return canSwipeFrom(target);
  }

  // haptics.js may be missing (an older bundle); then nothing plays.
  function feel(moment) {
    if (window.AppHaptics) window.AppHaptics[moment]();
  }

  // The rhymes lie over the lyrics; the lyrics move back a share of what the
  // rhymes cover, and the lyrics' chip and bar fade as they are covered.
  function makeScene() {
    const width = mainEl.offsetWidth;
    const coverAt = at => (width > 0 ? 1 - at / width : 1);
    const layers = [
      { el: document.querySelector('.rhymes-panel'), frameAt: at => ({ transform: `translateX(${at}px)` }) },
      {
        el: document.querySelector('.lyrics-panel'),
        frameAt: at => ({ transform: `translateX(${-readMotionNumber(UNDER_SHIFT_TOKEN) * width * coverAt(at)}px)` }),
      },
    ];
    for (const selector of ['.rhymes-chip', '.bottom-nav']) {
      const el = document.querySelector(selector);
      if (el) layers.push({ el, frameAt: at => ({ opacity: String(1 - coverAt(at)) }) });
    }
    return { width, layers };
  }

  function paint(at) {
    window.Spring.paintLayers(scene.layers, at);
  }

  function stopSpring() {
    if (!spring) return;
    left = spring.stop();
    spring = null;
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!canStartAt(touch, event.target)) return;
    const isCaught = Boolean(spring);
    stopSpring();
    const tab = currentTab();
    drag = {
      tab, isCaught, startX: touch.clientX, startY: touch.clientY, anchorX: 0, startLeft: left,
      isDragging: false, isPast: false, samples: [],
    };
  }

  function beginDrag(anchorX) {
    drag.isDragging = true;
    drag.anchorX = anchorX;
    if (drag.isCaught) return;
    scene = makeScene();
    left = drag.tab === LYRICS_TAB ? scene.width : 0;
    drag.startLeft = left;
    mainEl.classList.add(SWIPING_CLASS);
    document.body.classList.add(SWIPING_CLASS);
    feel('startTicks');
  }

  // One tick as the rhymes cross the middle, and none again until they have
  // backed over it.
  function tickAtMiddle() {
    const isOpenSide = left < scene.width / 2;
    const isPast = drag.tab === LYRICS_TAB ? isOpenSide : !isOpenSide;
    if (isPast && !drag.isPast) feel('tick');
    drag.isPast = isPast;
  }

  // Let go of a drag that never moved sideways: caught rhymes settle from
  // where they were held.
  function settleHeld() {
    settle(tabAfterRelease({ leftAt: left, velocity: 0, width: scene.width }), 0);
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    if (!drag.isDragging) {
      const dx = touch.clientX - drag.startX;
      const dy = touch.clientY - drag.startY;
      // Caught in motion, either way is a drag; dropped, they settle.
      const isMine = drag.isCaught
        ? (Math.abs(dx) < readMotionNumber(SLOP_TOKEN) && Math.abs(dy) < readMotionNumber(SLOP_TOKEN) ? null : Math.abs(dx) > Math.abs(dy))
        : isTabDrag({ tab: drag.tab, dx, dy });
      if (isMine === null) return;
      if (!isMine) {
        const dropped = drag;
        drag = null;
        if (dropped.isCaught) settleHeld();
        return;
      }
      beginDrag(touch.clientX);
    }
    event.preventDefault();
    drag.samples.push({ x: touch.clientX, t: event.timeStamp });
    left = Math.max(0, Math.min(scene.width, drag.startLeft + touch.clientX - drag.anchorX));
    paint(left);
    tickAtMiddle();
  }

  // The slide already brought the screen in, so its arrival fade is skipped.
  function skipArriveFade(panel) {
    if (!panel || typeof panel.getAnimations !== 'function') return;
    for (const animation of panel.getAnimations()) {
      if (animation.animationName === ARRIVE_ANIMATION) animation.finish();
    }
  }

  // Once at rest, the switch is made in the same frame the inline styles go,
  // so nothing moves.
  function finish(tab) {
    const resting = spring;
    const ended = scene;
    spring = null;
    scene = null;
    if (tab !== currentTab() && typeof window.switchMobileTab === 'function') {
      window.switchMobileTab(tab, 'swipe');
    }
    mainEl.classList.remove(SWIPING_CLASS);
    document.body.classList.remove(SWIPING_CLASS);
    for (const { el, frameAt } of ended.layers) {
      for (const property of Object.keys(frameAt(0))) el.style.removeProperty(property);
    }
    if (resting) resting.release();
    skipArriveFade(ended.layers[0].el);
    skipArriveFade(ended.layers[1].el);
  }

  // spring.js carries the rhymes on from the finger, at the finger's speed.
  function settle(tab, velocity) {
    // A spring with nowhere to go rests at once, before start() returns.
    let moving = null;
    let hasRested = false;
    moving = window.Spring.start({
      from: left, to: tab === RHYMES_TAB ? 0 : scene.width, velocity, layers: scene.layers,
      onRest: () => {
        hasRested = true;
        if (!moving || spring === moving) finish(tab);
      },
    });
    if (!hasRested) spring = moving;
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended) return;
    if (!ended.isDragging) {
      if (ended.isCaught) settleHeld();
      return;
    }
    const touch = event.changedTouches && event.changedTouches[0];
    const samples = touch ? [...ended.samples, { x: touch.clientX, t: event.timeStamp }] : ended.samples;
    const velocity = window.Spring.releaseVelocity(samples, event.timeStamp);
    feel('endTicks');
    settle(tabAfterRelease({ leftAt: left, velocity, width: scene.width }), velocity);
  }

  // Cancelled, they go back to where the drag began.
  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && (ended.isDragging || ended.isCaught)) settle(ended.tab, 0);
  }

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  // Not passive: a sideways drag must stop the page scrolling under it.
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd, { passive: true });
  document.addEventListener('touchcancel', onTouchCancel, { passive: true });

  window.TabSwipe = { tabAfterRelease, isTabDrag, canSwipeFrom, currentTab, isMoving };
})();
