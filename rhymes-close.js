// Closing the rhymes panel on desktop. The X in its corner puts it away and
// the lyrics take the room. While it is away, a chip over the lyrics names
// the word the panel holds and how many perfect rhymes it has; clicking the
// chip brings the panel back. Clicking a word in the lyrics only updates the
// chip, so the panel never pops back while the writer is working. Kept per
// device, like the sidebar. styles.css only acts on the closed state at
// desktop widths. On a phone the same chip and X switch between the lyrics
// and the rhymes, each full screen (app.js's switchMobileTab), and the desktop choice is left alone.
// A tap on the blank space of the phone rhymes screen also goes back.
(function exposeRhymesPanel(root) {
  'use strict';

  const STORAGE_KEY = 'rhymes_panel_open';
  const CLOSED_CLASS = 'rhymes-closed';
  // Plays the panel's slide in from the right. It stays on until the panel
  // closes: taken off while the panel shows, the panel would fall back to
  // its page-load settle and replay it from blank, a visible blink.
  const OPENING_CLASS = 'rhymes-opening';
  // Before any word is picked the chip names the panel itself, in plain ink.
  const EMPTY_CLASS = 'is-empty';
  // app.js sends it for every word the panel shows, with its perfect count.
  const WORD_SHOWN_EVENT = 'rhymes-word-shown';
  const OPEN_EVENT = 'rhymes_panel_open';
  const CLOSE_EVENT = 'rhymes_panel_close';

  const EMPTY_TITLE = 'Rhymes';
  const EMPTY_NOTE = 'Click a word in your lyrics';
  // On a phone the empty chip is the one line it shows.
  const EMPTY_NOTE_PHONE = 'Tap a word for rhymes';
  const PENDING_NOTE = 'Finding rhymes…';
  const MISSING_NOTE = 'Not in the dictionary';
  const NONE_NOTE = 'No perfect rhymes';
  const OPEN_LABEL = 'Open rhymes';
  // Matches styles.css's phone breakpoint.
  const PHONE_QUERY = '(max-width: 768px)';
  const LYRICS_TAB = 'lyrics';
  const RHYMES_TAB = 'rhymes';

  const main = document.querySelector('.main');
  const panel = document.getElementById('rhymes-panel');
  const closeBtn = document.getElementById('rhymes-close-btn');
  const chip = document.getElementById('rhymes-chip');
  const chipWord = document.getElementById('rhymes-chip-word');
  const chipNote = document.getElementById('rhymes-chip-note');
  const sortEl = document.getElementById('rhyme-sort');
  const resultsEl = document.getElementById('rhyme-results');
  const lookupEl = document.getElementById('rhyme-lookup');
  if (!main || !panel || !closeBtn || !chip || !chipWord || !chipNote) return;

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

  // Only how it was opened or closed is sent, never the word.
  function track(name, via) {
    if (typeof root.trackEvent === 'function') root.trackEvent(name, { via });
  }

  function isOpen() {
    return !main.classList.contains(CLOSED_CLASS);
  }

  function setOpen(open) {
    main.classList.toggle(CLOSED_CLASS, !open);
    if (!open) main.classList.remove(OPENING_CLASS);
    remember(open);
  }

  function isPhone() {
    if (typeof root.matchMedia !== 'function' || typeof root.switchMobileTab !== 'function') return false;
    return root.matchMedia(PHONE_QUERY).matches;
  }

  // The X disappears once pressed, so focus goes back to the words.
  function closeFromPanel(via) {
    if (isPhone()) {
      root.switchMobileTab(LYRICS_TAB, via);
      return;
    }
    setOpen(false);
    track(CLOSE_EVENT, via);
    const lyrics = document.getElementById('lyrics');
    if (lyrics) lyrics.focus();
  }

  // The chip disappears as the panel comes back, so focus lands on its X.
  function openFromChip() {
    if (isPhone()) {
      root.switchMobileTab(RHYMES_TAB, 'chip');
      closeBtn.focus();
      return;
    }
    main.classList.add(OPENING_CLASS);
    setOpen(true);
    track(OPEN_EVENT, 'chip');
    closeBtn.focus();
  }

  function noteFor({ status, perfectCount }) {
    if (status === 'pending') return PENDING_NOTE;
    if (status === 'missing') return MISSING_NOTE;
    if (!perfectCount) return NONE_NOTE;
    return perfectCount === 1 ? '1 perfect rhyme' : `${perfectCount} perfect rhymes`;
  }

  function showInChip(detail) {
    const word = detail && detail.word;
    chipWord.textContent = word || EMPTY_TITLE;
    const isPhoneWide = typeof root.matchMedia === 'function' && root.matchMedia(PHONE_QUERY).matches;
    const emptyNote = isPhoneWide ? EMPTY_NOTE_PHONE : EMPTY_NOTE;
    chipNote.textContent = word ? noteFor(detail) : emptyNote;
    chip.setAttribute('aria-label', word ? `${OPEN_LABEL} for ${word}` : OPEN_LABEL);
    chip.classList.toggle(EMPTY_CLASS, !word);
  }

  // Esc only counts inside the panel: pressed while writing, it would make
  // the rhymes vanish mid-line. The sort menu handles its own Esc.
  function handleKey(event) {
    if (event.key !== 'Escape' || (!isPhone() && !isOpen())) return;
    if (!panel.contains(event.target)) return;
    if (sortEl && sortEl.contains(event.target)) return;
    closeFromPanel('esc');
  }

  // On a phone, a tap on the empty space of the rhymes screen (under the
  // list, or the list's own padding) goes back to the lyrics. Only the bare
  // panel and bare list count: rows, chips, words and buttons never do. With
  // the keyboard up, the first tap only puts it away; with the sort menu
  // open, that tap is the menu's to close.
  function handleBlankTap(event) {
    if (!isPhone()) return;
    if (event.target !== panel && event.target !== resultsEl) return;
    if (sortEl && sortEl.querySelector && sortEl.querySelector('[role="menu"]:not([hidden])')) return;
    if (lookupEl && document.activeElement === lookupEl) {
      lookupEl.blur();
      return;
    }
    closeFromPanel('blank');
  }

  closeBtn.addEventListener('click', () => closeFromPanel('x'));
  panel.addEventListener('click', handleBlankTap);
  chip.addEventListener('click', openFromChip);
  document.addEventListener(WORD_SHOWN_EVENT, (event) => showInChip(event.detail));
  document.addEventListener('keydown', handleKey);
  showInChip(null);
  main.classList.toggle(CLOSED_CLASS, !readPreference());

  root.RhymesPanel = { isOpen, open: openFromChip, close: () => closeFromPanel('api') };
})(this);
