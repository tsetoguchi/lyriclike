// Swipes between the phone's lyrics and rhymes, the way iOS's own screens
// slide: a drag left on the lyrics brings the rhymes in from the right edge
// under the finger, and a drag right on the rhymes takes them back off, from
// anywhere, the screen's left edge too. The lyrics move a little the same way
// underneath. Let go past half the width, or flick, and it switches;
// otherwise it springs back. app.js's switchMobileTab does the switch, as
// the rhymes chip would. On the lyrics, a swipe right, and any from the left
// edge, belong to the sidebar (sidebar-swipe.js).
(function defineTabSwipe() {
  'use strict';

  const LYRICS_TAB = 'lyrics';
  const RHYMES_TAB = 'rhymes';
  const PHONE_QUERY = '(max-width: 768px)';
  // Matches sidebar-swipe.js's edge strip.
  const EDGE_PX = 20;
  // Movement before the drag picks a direction; a mostly vertical one is a
  // scroll and is left alone.
  const SLOP_PX = 10;
  // Clearly sideways: this many times more across than down.
  const SIDEWAYS_RATIO = 1.5;
  // Let go past this share of the width, it switches.
  const SWITCH_SHARE = 0.5;
  // A flick this fast switches however far it went; one back keeps it.
  const FLICK_PX_PER_MS = 0.5;
  // The finger's speed at release is read over its last moves this long.
  const SPEED_WINDOW_MS = 100;
  // How far the screen underneath moves, as a share of the width, when the
  // rhymes fully cover it. iOS moves the screen under a push about this much.
  const UNDER_SHIFT = 0.3;
  // On .main and <body> while a finger drags: both screens show, stacked.
  const SWIPING_CLASS = 'is-tab-swiping';
  // On .main and <body> once let go: the transition carries the rest of the way.
  const SETTLING_CLASS = 'is-tab-settling';
  // On <body>, 0 to 1: how much of the lyrics the rhymes cover. The chip and
  // the bottom bar fade by it.
  const COVER_PROPERTY = '--tab-swipe-cover';
  // The settle's length in styles.css, so the clean-up waits it out.
  const SETTLE_TOKEN = '--duration-slow';
  // The fade a panel plays when it shows (styles.css). After a slide it has
  // already been seen, so it is skipped.
  const ARRIVE_ANIMATION = 'page-settle';

  const mainEl = document.querySelector('.main');

  let drag = null;
  let isSettling = false;

  function currentTab() {
    return mainEl.classList.contains('show-rhymes') ? RHYMES_TAB : LYRICS_TAB;
  }

  function otherTab(tab) {
    return tab === LYRICS_TAB ? RHYMES_TAB : LYRICS_TAB;
  }

  // -1 on the lyrics (a drag left opens), +1 on the rhymes (a drag right goes back).
  function towardOther(tab) {
    return tab === LYRICS_TAB ? -1 : 1;
  }

  // Pure: whether the first moves are this tab's swipe. True, false (a scroll
  // or the other way, left alone), or null while too small to tell.
  function isTabDrag({ tab, dx, dy }) {
    if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return null;
    if (Math.abs(dx) < Math.abs(dy) * SIDEWAYS_RATIO) return false;
    return dx * towardOther(tab) > 0;
  }

  // Pure: which tab a drag let go here goes to, or null to spring back.
  // speed is the finger's at release, in px per ms, signed like dx.
  function tabAfterRelease({ tab, dx, speed, width }) {
    const toward = towardOther(tab);
    if (speed * toward >= FLICK_PX_PER_MS) return otherTab(tab);
    if (speed * toward <= -FLICK_PX_PER_MS) return null;
    return dx * toward > width * SWITCH_SHARE ? otherTab(tab) : null;
  }

  // Pure: where the rhymes' left edge sits: 0 fully open, width fully off.
  function rhymesLeftAt({ tab, dx, width }) {
    const from = tab === LYRICS_TAB ? width : 0;
    return Math.max(0, Math.min(width, from + dx));
  }

  function isBusy() {
    if (isSettling) return true;
    if (window.Sidebar && window.Sidebar.isOpen()) return true;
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

  // The left edge is the sidebar's, except on the rhymes: there a swipe
  // right from it goes back to the lyrics and the sidebar waits.
  function canStartAt(touch, target) {
    if (isBusy()) return false;
    if (touch.clientX <= EDGE_PX && currentTab() !== RHYMES_TAB) return false;
    return canSwipeFrom(target);
  }

  // haptics.js may be missing (an older bundle); then nothing plays.
  function feel(moment) {
    if (window.AppHaptics) window.AppHaptics[moment]();
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!canStartAt(touch, event.target)) return;
    drag = {
      tab: currentTab(), startX: touch.clientX, startY: touch.clientY,
      isDragging: false, dx: 0, isPast: false,
      moves: [{ x: touch.clientX, at: event.timeStamp }],
    };
  }

  function beginDrag() {
    drag.isDragging = true;
    drag.width = mainEl.offsetWidth;
    drag.lyrics = document.querySelector('.lyrics-panel');
    drag.rhymes = document.querySelector('.rhymes-panel');
    mainEl.classList.add(SWIPING_CLASS);
    document.body.classList.add(SWIPING_CLASS);
    feel('startTicks');
  }

  // The rhymes lie over the lyrics; the lyrics move back a share of what the
  // rhymes cover.
  function placeAt({ lyrics, rhymes, width }, left) {
    const cover = width > 0 ? 1 - left / width : 1;
    rhymes.style.transform = `translateX(${left}px)`;
    lyrics.style.transform = `translateX(${-UNDER_SHIFT * width * cover}px)`;
    document.body.style.setProperty(COVER_PROPERTY, String(cover));
  }

  function tickAtShare() {
    const isPast = drag.dx * towardOther(drag.tab) > drag.width * SWITCH_SHARE;
    if (isPast && !drag.isPast) feel('tick');
    drag.isPast = isPast;
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    drag.dx = touch.clientX - drag.startX;
    drag.moves.push({ x: touch.clientX, at: event.timeStamp });
    if (!drag.isDragging) {
      const isMine = isTabDrag({ tab: drag.tab, dx: drag.dx, dy: touch.clientY - drag.startY });
      if (isMine === null) return;
      if (!isMine) {
        drag = null;
        return;
      }
      beginDrag();
    }
    event.preventDefault();
    placeAt(drag, rhymesLeftAt(drag));
    tickAtShare();
  }

  // The finger's speed over its last moves, in px per ms.
  function speedAtRelease(moves) {
    const last = moves[moves.length - 1];
    const recent = moves.filter(move => last.at - move.at <= SPEED_WINDOW_MS);
    const first = recent[0];
    const elapsed = last.at - first.at;
    return elapsed > 0 ? (last.x - first.x) / elapsed : 0;
  }

  function readSettleMs() {
    return typeof window.readMotionMs === 'function' ? window.readMotionMs(SETTLE_TOKEN) : 0;
  }

  // The slide already brought the screen in, so its arrival fade is skipped.
  function skipArriveFade(panel) {
    if (typeof panel.getAnimations !== 'function') return;
    for (const animation of panel.getAnimations()) {
      if (animation.animationName === ARRIVE_ANIMATION) animation.finish();
    }
  }

  function finish(ended, next) {
    if (next && typeof window.switchMobileTab === 'function') window.switchMobileTab(next, 'swipe');
    mainEl.classList.remove(SWIPING_CLASS, SETTLING_CLASS);
    document.body.classList.remove(SWIPING_CLASS, SETTLING_CLASS);
    ended.rhymes.style.removeProperty('transform');
    ended.lyrics.style.removeProperty('transform');
    document.body.style.removeProperty(COVER_PROPERTY);
    skipArriveFade(ended.rhymes);
    skipArriveFade(ended.lyrics);
    isSettling = false;
  }

  // The panels' transition carries them on from where the finger left them.
  function settle(ended, next) {
    feel('endTicks');
    isSettling = true;
    mainEl.classList.add(SETTLING_CLASS);
    document.body.classList.add(SETTLING_CLASS);
    const endsOnRhymes = (next || ended.tab) === RHYMES_TAB;
    placeAt(ended, endsOnRhymes ? 0 : ended.width);
    setTimeout(() => finish(ended, next), readSettleMs());
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended || !ended.isDragging) return;
    const touch = event.changedTouches && event.changedTouches[0];
    if (touch) ended.dx = touch.clientX - ended.startX;
    settle(ended, tabAfterRelease({
      tab: ended.tab, dx: ended.dx, speed: speedAtRelease(ended.moves), width: ended.width,
    }));
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (ended && ended.isDragging) settle(ended, null);
  }

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  // Not passive: a sideways drag must stop the page scrolling under it.
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd, { passive: true });
  document.addEventListener('touchcancel', onTouchCancel, { passive: true });

  window.TabSwipe = { tabAfterRelease, isTabDrag, canSwipeFrom, currentTab };
})();
