// Closing the rhymes panel on desktop. The X in its corner puts it away and
// the lyrics take the room; clicking a word in the lyrics brings it back with
// that word's rhymes. Kept per device, like the sidebar. styles.css only acts
// on the closed state at desktop widths, so phones keep their two tabs.
(function exposeRhymesPanel(root) {
  'use strict';

  const STORAGE_KEY = 'rhymes_panel_open';
  const CLOSED_CLASS = 'rhymes-closed';
  // app.js sends it for a clicked word only, never for the word picked at a
  // new line, so writing on never reopens the panel.
  const WORD_CLICKED_EVENT = 'lyric-word-clicked';

  const main = document.querySelector('.main');
  const panel = document.getElementById('rhymes-panel');
  const closeBtn = document.getElementById('rhymes-close-btn');
  const sortEl = document.getElementById('rhyme-sort');
  if (!main || !panel || !closeBtn) return;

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

  function setOpen(open) {
    main.classList.toggle(CLOSED_CLASS, !open);
    remember(open);
  }

  // The X disappears once pressed, so focus goes back to the words.
  function closeFromPanel() {
    setOpen(false);
    const lyrics = document.getElementById('lyrics');
    if (lyrics) lyrics.focus();
  }

  function openForClickedWord() {
    if (!isOpen()) setOpen(true);
  }

  // Esc only counts inside the panel: pressed while writing, it would make
  // the rhymes vanish mid-line. The sort menu handles its own Esc.
  function handleKey(event) {
    if (event.key !== 'Escape' || !isOpen()) return;
    if (!panel.contains(event.target)) return;
    if (sortEl && sortEl.contains(event.target)) return;
    closeFromPanel();
  }

  closeBtn.addEventListener('click', closeFromPanel);
  document.addEventListener(WORD_CLICKED_EVENT, openForClickedWord);
  document.addEventListener('keydown', handleKey);
  main.classList.toggle(CLOSED_CLASS, !readPreference());

  root.RhymesPanel = { isOpen, open: () => setOpen(true), close: closeFromPanel };
})(this);
