// A tap on the phone's clock scrolls the list in front back to the top, as
// it does in every iPhone app. The status bar plugin (@capacitor/status-bar)
// sends 'statusTap' on iOS only, so on the website and on Android nothing
// here ever runs. The list in front is the open sidebar's pages, else the
// phone's Rhymes tab, else the lyrics. The start screen has nothing to scroll.
(function defineStatusBarTap(root) {
  'use strict';

  const STATUS_TAP_EVENT = 'statusTap';
  const PHONE_QUERY = '(max-width: 768px)';
  const SIDEBAR = 'sidebar';
  const RHYMES = 'rhymes';
  const LYRICS = 'lyrics';

  // Pure: which list a tap scrolls, or null for none.
  function frontList({ isHubShowing, hasSidebarOpen, isRhymesTab }) {
    if (isHubShowing) return null;
    if (hasSidebarOpen) return SIDEBAR;
    if (isRhymesTab) return RHYMES;
    return LYRICS;
  }

  function isShown(el) {
    return Boolean(el) && !el.hidden && el.getClientRects().length > 0;
  }

  // The Rhymes tab shows either the rhyme list or one of the other word tabs.
  function rhymesScroller() {
    const tabBody = document.getElementById('panel-tab-body');
    return isShown(tabBody) ? tabBody : document.getElementById('rhyme-results');
  }

  function scrollerFor(list) {
    if (list === SIDEBAR) return document.getElementById('lyrics-list-items');
    if (list === RHYMES) return rhymesScroller();
    if (list === LYRICS) return document.querySelector('.lyrics-area');
    return null;
  }

  function onStatusTap() {
    const mainEl = document.querySelector('.main');
    const list = frontList({
      isHubShowing: Boolean(window.isHubShowing && window.isHubShowing()),
      hasSidebarOpen: Boolean(window.Sidebar && window.Sidebar.isOpen()),
      isRhymesTab: window.matchMedia(PHONE_QUERY).matches
        && Boolean(mainEl) && mainEl.classList.contains('show-rhymes'),
    });
    const scroller = scrollerFor(list);
    if (!scroller || scroller.scrollTop === 0) return;
    // motion.js's isMotionReduced: with Reduce Motion on, it jumps.
    const reduced = typeof isMotionReduced === 'function' && isMotionReduced();
    scroller.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }

  const StatusBarTap = { frontList };

  if (typeof module === 'object' && module.exports) {
    module.exports = StatusBarTap;
  } else {
    root.addEventListener(STATUS_TAP_EVENT, onStatusTap);
  }
})(typeof window !== 'undefined' ? window : globalThis);
