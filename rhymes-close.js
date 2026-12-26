// Closing the rhymes panel on desktop. The X in its corner puts it away and
// the lyrics take the room. While it is away, a chip over the lyrics names
// the word the panel holds and how many perfect rhymes it has; clicking the
// chip brings the panel back. Clicking a word in the lyrics only updates the
// chip, so the panel never pops back while the writer is working. Kept per
// device, like the sidebar. styles.css only acts on the closed state at
// desktop widths. On a phone the same chip and X switch between the lyrics
// and the rhymes, each full screen (app.js's switchMobileTab), and the desktop choice is left alone.
// A tap on the blank space of the phone rhymes screen also goes back, and
// pressing and holding the chip peeks at the rhymes until the finger lifts.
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
  // Sent as the desktop panel closes or comes back (rhymes-button.js).
  const TOGGLED_EVENT = 'rhymes-panel-toggled';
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
    document.dispatchEvent(new Event(TOGGLED_EVENT));
  }

  // The X disappears once pressed, so focus goes back to the words.
  function closeFromPanel(via) {
    if (root.isMobileView()) {
      root.switchMobileTab(LYRICS_TAB, via);
      return;
    }
    setOpen(false);
    track(CLOSE_EVENT, via);
    const lyrics = document.getElementById('lyrics');
    if (lyrics) lyrics.focus();
  }

  // The chip disappears as the panel comes back, so focus lands on its X.
  // A tap or click (detail 1+) gets no ring: an iPhone tap doesn't focus the
  // chip, so WebKit would read the move as keyboard use and draw one. Enter,
  // Space and the shortcut (no event) keep it. The X is still past the edge
  // as the panel slides in, and Safari would scroll the lyrics sideways to
  // reach it, so the focus never scrolls.
  function openFromChip(event) {
    const focusOptions = { preventScroll: true };
    if (event && event.detail > 0) focusOptions.focusVisible = false;
    if (root.isMobileView()) {
      root.switchMobileTab(RHYMES_TAB, 'chip');
      closeBtn.focus(focusOptions);
      return;
    }
    main.classList.add(OPENING_CLASS);
    setOpen(true);
    track(OPEN_EVENT, 'chip');
    closeBtn.focus(focusOptions);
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
    const emptyNote = root.isMobileView() ? EMPTY_NOTE_PHONE : EMPTY_NOTE;
    chipNote.textContent = word ? noteFor(detail) : emptyNote;
    chip.setAttribute('aria-label', word ? `${OPEN_LABEL} for ${word}` : OPEN_LABEL);
    chip.classList.toggle(EMPTY_CLASS, !word);
  }

  // Esc only counts inside the panel: pressed while writing, it would make
  // the rhymes vanish mid-line. The sort menu handles its own Esc.
  function handleKey(event) {
    if (event.key !== 'Escape' || (!root.isMobileView() && !isOpen())) return;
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
    if (!root.isMobileView()) return;
    if (event.target !== panel && event.target !== resultsEl) return;
    if (sortEl && sortEl.querySelector && sortEl.querySelector('[role="menu"]:not([hidden])')) return;
    if (lookupEl && document.activeElement === lookupEl) {
      lookupEl.blur();
      return;
    }
    dismissToLyrics('blank');
  }

  // How far a full screen drops as it is put away, or rises from as it
  // is peeked at (tokens.css).
  function readDrop() {
    return getComputedStyle(document.documentElement).getPropertyValue('--dismiss-drop').trim();
  }

  // With Reduce Motion on, it swaps at once.
  function canAnimate() {
    return typeof panel.animate === 'function' && !root.isMotionReduced();
  }

  // The panel's own motion; a new one takes over from wherever the last
  // one had got to, so letting go mid-rise turns straight back.
  let motion = null;
  function playOnPanel(toFrame, easeToken) {
    const now = getComputedStyle(panel);
    const fromFrame = { opacity: now.opacity, transform: now.transform };
    if (motion) motion.cancel();
    motion = panel.animate([fromFrame, toFrame], {
      duration: root.readMotionMs('--duration-slow'),
      easing: root.readMotionEase(easeToken),
      fill: 'forwards',
    });
    return motion;
  }

  // The rhymes drop a little and fade, then the lyrics take the screen.
  // The panel is set back after the swap, so it opens clean next time.
  // Taps during the fade are ignored.
  let isDismissing = false;
  function dismissToLyrics(via) {
    if (isDismissing) return;
    if (!canAnimate()) {
      closeFromPanel(via);
      return;
    }
    isDismissing = true;
    const fade = playOnPanel({ opacity: 0, transform: `translateY(${readDrop()})` }, '--ease-exit');
    fade.finished.catch(() => {}).then(() => {
      closeFromPanel(via);
      fade.cancel();
      if (motion === fade) motion = null;
      isDismissing = false;
    });
  }

  // Press and hold the chip on a phone to glance at the rhymes: they rise
  // into view while the finger stays down, and drop back to the lyrics on
  // letting go. A quick tap still opens them for good (openFromChip).
  // The chip hides as the rhymes show, so the end of the press is heard on
  // the window, by touch events that keep coming after their target hides.
  // The same hold, slop and after-hold guard as the bar switches
  // (switch-name-hold.js), from tokens.css.
  const PEEK_HOLD_TOKEN = '--duration-hold';
  const PEEK_SLOP_TOKEN = '--touch-slop';
  const AFTER_PEEK_TOKEN = '--duration-after-hold';
  let press = null;
  let peekedUntil = 0;

  function startPeek() {
    press.isPeeking = true;
    root.AppHaptics.snap();
    // The let-go's lighter bump comes next (endPress).
    root.AppHaptics.prepareTap();
    root.switchMobileTab(RHYMES_TAB, 'peek');
    if (!canAnimate()) return;
    // Starts from below and clear, not from where the hidden panel sat.
    if (motion) motion.cancel();
    motion = panel.animate(
      [{ opacity: 0, transform: `translateY(${readDrop()})` }, { opacity: 1, transform: 'none' }],
      {
        duration: root.readMotionMs('--duration-slow'),
        easing: root.readMotionEase('--ease-enter'),
      },
    );
  }

  function onChipPointerDown(event) {
    press = null;
    if (event.pointerType !== 'touch' || !root.isMobileView() || isDismissing) return;
    press = { x: event.clientX, y: event.clientY, isPeeking: false };
    // Readies the peek's snap now, so it lands with the rhymes.
    root.AppHaptics.prepareSnap();
    press.timer = setTimeout(startPeek, readMotionMs(PEEK_HOLD_TOKEN));
  }

  function onChipPointerMove(event) {
    if (!press || press.isPeeking) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > readMotionNumber(PEEK_SLOP_TOKEN)) cancelPress();
  }

  // Before the peek, a cancelled press (a scroll) just stops the timer.
  // Once peeking, the browser may cancel the pointer as the chip hides;
  // only the finger lifting ends it.
  function onChipPointerCancel() {
    if (press && !press.isPeeking) cancelPress();
  }

  function cancelPress() {
    if (!press) return;
    clearTimeout(press.timer);
    press = null;
  }

  function endPress(event) {
    const ended = press;
    press = null;
    if (!ended) return;
    clearTimeout(ended.timer);
    if (!ended.isPeeking) return;
    peekedUntil = event.timeStamp + readMotionMs(AFTER_PEEK_TOKEN);
    // A firmer bump as the peek opens, a light one as it lets go.
    root.AppHaptics.tap();
    dismissToLyrics('peek');
  }

  // Capture, so it runs before the chip's own click opens the rhymes.
  function onChipClick(event) {
    if (!peekedUntil || event.timeStamp > peekedUntil) return;
    peekedUntil = 0;
    event.stopImmediatePropagation();
  }

  // In the iOS app Apple draws the chip (glass-buttons.js) and has the
  // finger, so its hold arrives as one event: start when it has been held
  // long enough, end when the finger lifts. Apple's own tap stays a click.
  function onNativeHold(event) {
    const phase = event.detail && event.detail.phase;
    if (phase === 'start') {
      if (!root.isMobileView() || isDismissing) return;
      clearTimeout(press && press.timer);
      press = { x: 0, y: 0, isPeeking: false };
      startPeek();
    } else if (phase === 'end') {
      endPress(event);
    }
  }

  closeBtn.addEventListener('click', () => closeFromPanel('x'));
  panel.addEventListener('click', handleBlankTap);
  chip.addEventListener('click', onChipClick, true);
  chip.addEventListener('click', openFromChip);
  chip.addEventListener('pointerdown', onChipPointerDown);
  chip.addEventListener('pointermove', onChipPointerMove);
  chip.addEventListener('pointercancel', onChipPointerCancel);
  chip.addEventListener('native-glass-hold', onNativeHold);
  // A held press peeks here, not the system's menu.
  chip.addEventListener('contextmenu', (event) => {
    if (press) event.preventDefault();
  });
  root.addEventListener('pointerup', endPress);
  root.addEventListener('touchend', endPress);
  root.addEventListener('touchcancel', endPress);
  document.addEventListener(WORD_SHOWN_EVENT, (event) => showInChip(event.detail));
  document.addEventListener('keydown', handleKey);
  showInChip(null);
  main.classList.toggle(CLOSED_CLASS, !readPreference());

  root.RhymesPanel = { isOpen, open: openFromChip, close: () => closeFromPanel('api') };
})(this);
