// A first visit starts quiet (sidebar-boot.js sets the classes before the
// first paint). The rhymes and the bar under the lyrics (on a phone, the
// rhymes chip and the bottom bar) stay away while the words are coming, and
// come back once the writer stops: at the first pause, or when they leave
// the page. The rail's shortcuts come back when the sidebar is opened. A
// signed-in writer, or one who opens the example, gets everything at once.
(function startQuiet() {
  'use strict';

  const body = document.body;
  if (!body.classList.contains('quiet-rail')) return;

  // tokens.css says why this long.
  const PAUSE_TOKEN = '--duration-quiet-pause';

  const lyrics = document.getElementById('lyrics');
  let pauseTimer = null;

  function hasWords() {
    return lyrics.value.trim() !== '';
  }

  function stopListening() {
    clearTimeout(pauseTimer);
    lyrics.removeEventListener('input', waitForPause);
    lyrics.removeEventListener('blur', finishAfterWriting);
  }

  function finish({ pop = false } = {}) {
    clearTimeout(pauseTimer);
    if (!hasWords()) return;
    body.classList.remove('quiet-start', 'quiet-bar');
    stopListening();
    if (pop) popIn();
  }

  // Only the writer stopping earns the bubbles. The example and a signed-in
  // writer get the page as it is.
  function finishAfterWriting() {
    finish({ pop: true });
  }

  function waitForPause(event) {
    // Words the page put in itself (the example opening) aren't a writer
    // mid-thought, so they show everything now. The tour starts right
    // after and needs the switches and the rhymes on screen.
    if (!event.isTrusted) {
      finish();
      return;
    }
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(finishAfterWriting, readMotionMs(PAUSE_TOKEN));
  }

  function endAll() {
    body.classList.remove('quiet-start', 'quiet-bar', 'quiet-rail');
    stopListening();
  }

  // ── The bubbles ──
  //
  // The buttons pop in one at a time, a ripple out from where the eye
  // already is. On a phone that is the rhymes chip: it sits just under the
  // words being written and opens what the app is for, so it goes first,
  // and the bar's buttons follow nearest-first, outward along the thumb's
  // row. On a computer, with no chip yet, the ripple starts under the
  // writing and runs out along the bar beneath it. Order by distance, not
  // by the page's order, so it holds wherever a button has been moved.
  // Panels and bars are surfaces, not bubbles: they fade in under the
  // buttons, since a whole panel growing from 0.6 would lurch.
  const BUBBLE_SELECTOR = '#rhymes-chip, .mobile-tab, #syllable-toggle, #rhyme-scheme-toggle, '
    + '#internal-rhyme-toggle, #bar-places > *, #lyric-bar-actions > *';
  const SURFACE_SELECTOR = '#rhymes-panel, #resize-handle, #lyric-bar, #bar-switches';
  // A bar tucked under the keyboard or away for scrolling shows its
  // buttons with its own slide later; popping them unseen would waste it.
  const HIDDEN_BAR = '.bottom-nav.keyboard-up, .bottom-nav.ducked, .bottom-nav.off-screen';
  // Where Apple's own bar stands in (glass-bar.js), the page's copies of its
  // buttons are laid out but hidden. They still count: their spots set the
  // order, and Apple's bar plays their bubbles from the plan sent below.
  const APPLE_BAR_PILLS = 'html.glass-bar-native .bottom-nav:not(.has-bar-slot) > .bar-switches, '
    + 'html.glass-bar-native .bottom-nav:not(.has-bar-slot) > .bar-places';
  const POP_EVENT = 'quiet-pop';
  const SETTLE_EVENT = 'quiet-pop-settle';

  function isShown(el) {
    if (el.closest(HIDDEN_BAR) || el.closest('[hidden]')) return false;
    if (el.getClientRects().length === 0) return false;
    return getComputedStyle(el).visibility !== 'hidden' || Boolean(el.closest(APPLE_BAR_PILLS));
  }

  // Each bubble lands with a tap in the hand, so the ripple is felt as well
  // as seen. Only the phone apps can play it (haptics.js).
  function feelPop() {
    AppHaptics.pop();
  }

  function centerOf(el) {
    const box = el.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  // Nearest first, one at a time. Two buttons as far away go left to right,
  // the way the eye reads the row.
  function rippleOrder(bubbles) {
    const chip = bubbles.find(el => el.id === 'rhymes-chip');
    const origin = centerOf(chip || lyrics);
    return bubbles
      .map(el => {
        const { x, y } = centerOf(el);
        return { el, x, distance: Math.round(Math.hypot(x - origin.x, y - origin.y)) };
      })
      .sort((a, b) => a.distance - b.distance || a.x - b.x)
      .map(({ el }) => el);
  }

  // The step between bubbles, shortened only if there are so many that the
  // last would land past the cap.
  function gapFor(count, popMs) {
    const gapMs = readMotionMs('--stagger-bubble');
    if (count < 2) return gapMs;
    return Math.min(gapMs, (readMotionMs('--bubble-total-max') - popMs) / (count - 1));
  }

  function popIn() {
    const bubbles = [...document.querySelectorAll(BUBBLE_SELECTOR)].filter(isShown);
    const surfaces = [...document.querySelectorAll(SURFACE_SELECTOR)].filter(isShown);
    if (!bubbles.length && !surfaces.length) return;

    const fadeMs = readMotionMs('--duration-fast');
    const fadeEase = readMotionEase('--ease-enter');
    const animations = [];
    const taps = [];
    AppHaptics.preparePop();
    const fade = (el, duration, delay = 0) => animations.push(el.animate(
      { opacity: [0, 1] },
      { duration, delay, easing: fadeEase, fill: 'backwards' },
    ));

    // Reduce Motion: no growing, everything fades in together.
    if (isMotionReduced()) {
      [...surfaces, ...bubbles].forEach(el => fade(el, readMotionMs('--duration-base')));
      if (bubbles.length) feelPop();
    } else {
      const popMs = readMotionMs('--duration-bubble');
      const from = readMotionToken('--bubble-from');
      // Safari before 17.2 can't read linear() and would throw. The pop
      // curve races out and settles the same way, without the bounce.
      const spring = readMotionEase('--ease-bubble');
      const popEase = window.CSS?.supports('animation-timing-function', spring)
        ? spring : readMotionEase('--ease-pop');
      surfaces.forEach(el => fade(el, readMotionMs('--duration-base')));
      const ordered = rippleOrder(bubbles);
      const gapMs = gapFor(ordered.length, popMs);
      ordered.forEach((el, step) => {
        const delay = step * gapMs;
        // Scale grows from the button's own centre (the default origin).
        // The chip's centring rides on `translate`, so it stays put.
        animations.push(el.animate(
          { transform: [`scale(${from})`, 'none'] },
          { duration: popMs, delay, easing: popEase, fill: 'backwards' },
        ));
        fade(el, fadeMs, delay);
        taps.push(setTimeout(feelPop, delay));
      });
      // Apple's bar can't be animated from the page: it plays the same plan.
      document.dispatchEvent(new CustomEvent(POP_EVENT, {
        detail: { steps: ordered.map((el, step) => ({ id: el.id, delay: step * gapMs })), duration: popMs },
      }));
    }

    // Typing or tapping mid-pop puts every button in place at once.
    const settle = () => {
      animations.forEach(animation => animation.finish());
      taps.forEach(clearTimeout);
      document.dispatchEvent(new CustomEvent(SETTLE_EVENT));
      stopSettling();
    };
    const stopSettling = () => {
      document.removeEventListener('pointerdown', settle, true);
      document.removeEventListener('keydown', settle, true);
      lyrics.removeEventListener('input', settle);
    };
    document.addEventListener('pointerdown', settle, true);
    document.addEventListener('keydown', settle, true);
    lyrics.addEventListener('input', settle);
    Promise.all(animations.map(animation => animation.finished)).then(stopSettling, stopSettling);
  }

  lyrics.addEventListener('input', waitForPause);
  lyrics.addEventListener('blur', finishAfterWriting);
  document.addEventListener('sidebar-change', () => {
    if (body.classList.contains('sidebar-open')) body.classList.remove('quiet-rail');
  });
  document.addEventListener('auth-checked', () => {
    if (window.currentUser) endAll();
  });
  // In the phone app the system may have cleared every first-visit mark
  // while the sign-in survived. The phone says so long before the server
  // does, while the launch logo is still up.
  const savedSession = window.NativeShell && window.NativeShell.hasSavedSession;
  if (savedSession) {
    savedSession.then((signedIn) => {
      if (signedIn) endAll();
    });
  }
  if (window.currentUser) endAll();
  // Words already on the page at load (the example) show everything now.
  else finish();
})();
