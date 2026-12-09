// Opens the docked sidebar before the first paint. sidebar.js runs at the end
// of the page, so without this the page draws at the rail's width and then
// jumps right by the sidebar's. The two must agree on the width and the key.
(function openDockedSidebarEarly() {
  'use strict';

  const SIDEBAR_STORAGE_KEY = 'sidebar_open';
  const SIDEBAR_DOCK_QUERY = '(min-width: 1200px)';
  const SIDEBAR_OPEN_CLASS = 'sidebar-open';

  function isOpenPreferred() {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  }

  // A first visit on a wide screen starts quiet: the page and its title,
  // with the sidebar, the rhymes and the bar under the lyrics put away until
  // there are words for them (quiet-start.js). "First" means this device has
  // no draft, no example seen, no word written and no sidebar choice made.
  const QUIET_QUERY = '(min-width: 769px)';
  const FIRST_VISIT_UNSET_KEYS = ['swag_draft', 'sample_seen', 'first_write_tracked', SIDEBAR_STORAGE_KEY];
  const QUIET_CLASSES = ['quiet-start', 'quiet-bar', 'quiet-rail'];

  function isFirstVisit() {
    try {
      return FIRST_VISIT_UNSET_KEYS.every(key => localStorage.getItem(key) === null);
    } catch {
      return false;
    }
  }

  if (window.matchMedia(QUIET_QUERY).matches && isFirstVisit()) {
    document.body.classList.add(...QUIET_CLASSES);
    return;
  }

  if (window.matchMedia(SIDEBAR_DOCK_QUERY).matches && isOpenPreferred()) {
    document.body.classList.add(SIDEBAR_OPEN_CLASS);
  }
})();
