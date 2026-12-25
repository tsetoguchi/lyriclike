// Getting around the desktop page without the mouse: a skip link past the
// sidebar to the lyrics, and four shortcuts.
//   Ctrl/⌘ + \   show or hide the sidebar
//   Ctrl/⌘ + .   open or close the rhymes panel
//   Ctrl/⌘ + K   look up a word
//   Ctrl/⌘ + /   show or hide the list of these (shortcuts-list.js)
// None of them is a browser shortcut a page cannot take back (Chrome keeps
// Ctrl+N, T and W; Safari's ⌘. only stops a page that is loading).
(function exposeKeyboardShortcuts(root) {
  'use strict';

  const doc = root.document;
  const isMac = /Mac|iPhone|iPad/.test(root.navigator.platform || '');
  const MOD_LABEL = isMac ? '⌘' : 'Ctrl+';
  // The phone has its own way between lyrics and rhymes, and no keyboard to
  // speak of. A keyboard on a narrow window still gets the sidebar and lookup.
  // A phone on its side is past that width but keeps the phone layout, so
  // it is left out, as styles.css leaves it out of the wide layout.
  const PANEL_QUERY = root.matchMedia('(min-width: 769px) and (min-height: 501px), '
    + '(min-width: 769px) and (pointer: fine), (min-width: 769px) and (pointer: none)');

  const SHORTCUTS = {
    '\\': { keys: isMac ? 'Meta+\\' : 'Control+\\', run: toggleSidebar },
    '.': { keys: isMac ? 'Meta+.' : 'Control+.', run: toggleRhymes },
    k: { keys: isMac ? 'Meta+K' : 'Control+K', run: focusLookup },
    '/': { keys: isMac ? 'Meta+/' : 'Control+/', run: toggleList },
  };

  function toggleSidebar() {
    const sidebar = root.Sidebar;
    if (!sidebar) return false;
    if (sidebar.isOpen()) sidebar.hide();
    else sidebar.show();
    return true;
  }

  function toggleRhymes() {
    const panel = root.RhymesPanel;
    if (!panel || !PANEL_QUERY.matches) return false;
    if (panel.isOpen()) {
      panel.close();
      return true;
    }
    // Opened by a click, focus goes to the panel's X. Opened from the
    // keyboard mid-line, the writer keeps typing where they were.
    const writing = doc.activeElement;
    panel.open();
    if (writing && writing.id === 'lyrics') writing.focus();
    return true;
  }

  function focusLookup() {
    const input = doc.getElementById('rhyme-lookup');
    if (!input) return false;
    const panel = root.RhymesPanel;
    if (panel && PANEL_QUERY.matches && !panel.isOpen()) panel.open();
    input.focus();
    input.select();
    return true;
  }

  function toggleList() {
    const list = root.ShortcutsList;
    if (!list) return false;
    list.toggle();
    return true;
  }

  // An open dialog owns the keys; the page under it stays as it is. A closed
  // one is still in the page, faded out with visibility: hidden.
  function isDialogOpen() {
    return Array.from(doc.querySelectorAll('[aria-modal="true"]')).some(isShown);
  }

  function isShown(el) {
    if (el.checkVisibility) return el.checkVisibility({ visibilityProperty: true });
    return el.getClientRects().length > 0 && root.getComputedStyle(el).visibility !== 'hidden';
  }

  function handleKey(event) {
    const mod = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!mod || event.altKey || event.shiftKey || event.repeat) return;
    const shortcut = SHORTCUTS[event.key.toLowerCase()];
    if (!shortcut) return;
    // The list is a dialog too, but its own key closes it again.
    const listOpen = shortcut.run === toggleList && root.ShortcutsList && root.ShortcutsList.isOpen();
    if (!listOpen && isDialogOpen()) return;
    if (shortcut.run()) event.preventDefault();
  }

  // The buttons say their shortcut, to the eye in the tooltip and to a
  // screen reader in aria-keyshortcuts.
  function label(id, key) {
    const el = doc.getElementById(id);
    if (!el) return;
    el.setAttribute('aria-keyshortcuts', SHORTCUTS[key].keys);
    const title = el.getAttribute('title');
    if (title) el.setAttribute('title', title + ' (' + MOD_LABEL + key.toUpperCase() + ')');
  }

  function skipToLyrics(event) {
    const lyrics = doc.getElementById('lyrics');
    if (!lyrics) return;
    event.preventDefault();
    lyrics.focus();
  }

  doc.addEventListener('keydown', handleKey);
  const skip = doc.getElementById('skip-to-lyrics');
  if (skip) skip.addEventListener('click', skipToLyrics);
  label('rail-open-btn', '\\');
  label('sidebar-close-btn', '\\');
  label('rhymes-close-btn', '.');
  label('rhymes-chip', '.');
  label('rhyme-lookup', 'k');
  label('shortcuts-open', '/');
  label('account-shortcuts-btn', '/');
  // The Rhymes button switch says this key in words.
  const rhymesKey = doc.getElementById('rhymes-button-key');
  if (rhymesKey && isMac) rhymesKey.textContent = 'Command';

  root.KeyboardShortcuts = { handleKey, MOD_LABEL };
})(this);
