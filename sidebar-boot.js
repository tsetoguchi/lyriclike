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

  // A first visit starts quiet: the page and its title, with the sidebar,
  // the rhymes and the bar under the lyrics put away until there are words
  // for them (quiet-start.js). On a phone that is the Lyrics / Rhymes tabs
  // and the bottom bar. "First" means this device has
  // no draft, no example seen, no word written and no sidebar choice made,
  // and nobody has signed in or saved here. Safari and the phone app's
  // webview can clear all of these while the sign-in lives on, so a
  // signed-in writer is caught later too (quiet-start.js).
  const FIRST_VISIT_UNSET_KEYS = [
    'swag_draft', 'sample_seen', 'first_write_tracked', SIDEBAR_STORAGE_KEY,
    'signed_in_hint', 'first_sign_in_tracked', 'first_save_tracked',
  ];
  const QUIET_CLASSES = ['quiet-start', 'quiet-bar', 'quiet-rail'];

  function isFirstVisit() {
    try {
      return FIRST_VISIT_UNSET_KEYS.every(key => localStorage.getItem(key) === null);
    } catch {
      return false;
    }
  }

  if (isFirstVisit()) {
    document.body.classList.add(...QUIET_CLASSES);
    return;
  }

  if (window.matchMedia(SIDEBAR_DOCK_QUERY).matches && isOpenPreferred()) {
    document.body.classList.add(SIDEBAR_OPEN_CLASS);
  }
})();
