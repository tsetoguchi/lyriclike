// Closing the rhymes panel on desktop. The X in its corner puts it away and
// the lyrics take the room; the Rhymes button in the bar under the lyrics
// brings it back. Kept per device, like the sidebar. styles.css only acts on
// the closed state at desktop widths, so phones keep their two tabs.
(function exposeRhymesPanel(root) {
  'use strict';

  const STORAGE_KEY = 'rhymes_panel_open';
  const CLOSED_CLASS = 'rhymes-closed';

  const main = document.querySelector('.main');
  const panel = document.getElementById('rhymes-panel');
  const closeBtn = document.getElementById('rhymes-close-btn');
  const openBtn = document.getElementById('rhymes-open-btn');
  const sortEl = document.getElementById('rhyme-sort');
  if (!main || !panel || !closeBtn || !openBtn) return;

  // Storage that cannot be read leaves it open: the rhymes are the default.
  function readPreference() {
    try {
      return localStorage.getItem(STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  }

  function remember(isOpen) {
    try {
      localStorage.setItem(STORAGE_KEY, isOpen ? '1' : '0');
    } catch {
      // Not remembered this time; the panel still opens and closes.
    }
  }

  function isOpen() {
    return !main.classList.contains(CLOSED_CLASS);
  }

  // Either button disappears once pressed, so focus goes back to the words.
  function setOpen(open) {
    main.classList.toggle(CLOSED_CLASS, !open);
    remember(open);
    const lyrics = document.getElementById('lyrics');
    if (lyrics) lyrics.focus();
  }

  // Esc only counts inside the panel: pressed while writing, it would make
  // the rhymes vanish mid-line. The sort menu handles its own Esc.
  function handleKey(event) {
    if (event.key !== 'Escape' || !isOpen()) return;
    if (!panel.contains(event.target)) return;
    if (sortEl && sortEl.contains(event.target)) return;
    setOpen(false);
  }

  closeBtn.addEventListener('click', () => setOpen(false));
  openBtn.addEventListener('click', () => setOpen(true));
  document.addEventListener('keydown', handleKey);
  main.classList.toggle(CLOSED_CLASS, !readPreference());

  root.RhymesPanel = { isOpen, open: () => setOpen(true), close: () => setOpen(false) };
})(this);
