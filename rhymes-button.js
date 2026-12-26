// Hiding the rhymes button (#rhymes-chip). On a phone a flick down on it puts
// it away, with an Undo where it was, and the account page's "Rhymes button"
// switch does the same and is the way back. On a computer the button only
// shows while the rhymes panel is closed. Switched off there, closing the
// panel says "Rhymes hidden" once. Undo turns the button back on, on both. A
// swipe left on the lyrics still opens the rhymes. Kept per device while
// signed in; signed out there is no account page to bring it back from, so it
// returns with the next page load.
//
// Hidden, it is only out of sight: VoiceOver, which can't make the swipe,
// still finds it (styles.css). In the iOS app Apple draws the button and has
// the finger (glass-buttons.js), so its flick arrives as one event, already
// played.
(function defineRhymesButton(root) {
  'use strict';

  const STORAGE_KEY = 'rhymes_button_hidden';
  const HIDDEN_CLASS = 'rhymes-button-hidden';
  const NATIVE_MARK = 'data-native-glass';
  const NATIVE_FLICK_EVENT = 'native-glass-flick';
  const HIDE_EVENT = 'rhymes_button_hide';
  const SHOW_EVENT = 'rhymes_button_show';
  // Long enough to read it and reach Undo.
  const NOTE_MS = 8000;
  // How clear the button still is once it has gone far enough to hide.
  const FADED = 0.4;

  const { document } = root;
  const html = document.documentElement;
  const chip = document.getElementById('rhymes-chip');
  const note = document.getElementById('rhymes-button-note');
  const undoBtn = document.getElementById('rhymes-button-undo');
  const switchBtn = document.getElementById('rhymes-button-toggle-btn');
  if (!chip || !note || !undoBtn || !switchBtn) return;

  let noteTimer = 0;
  let noteFade = null;

  function isHidden() {
    return html.classList.contains(HIDDEN_CLASS);
  }

  // Storage that can't be read leaves the button showing.
  function readSaved() {
    try {
      return root.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  function save(hidden) {
    try {
      if (hidden) root.localStorage.setItem(STORAGE_KEY, '1');
      else root.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Not remembered this time; it still hides and shows.
    }
  }

  // Without its mark, Apple's copy goes too.
  function paint(hidden) {
    html.classList.toggle(HIDDEN_CLASS, hidden);
    if (hidden) chip.removeAttribute(NATIVE_MARK);
    else chip.setAttribute(NATIVE_MARK, '');
    switchBtn.setAttribute('aria-checked', String(!hidden));
  }

  function setHidden(hidden, via) {
    paint(hidden);
    // currentUser is null only once the server has said signed out.
    save(hidden && root.currentUser !== null);
    if (typeof root.trackEvent === 'function') root.trackEvent(hidden ? HIDE_EVENT : SHOW_EVENT, { via });
  }

  // Fades over the step Apple's glass buttons fade over (glass-buttons.js),
  // out of reach as it goes. With Reduce Motion on, it goes at once.
  function closeNote() {
    root.clearTimeout(noteTimer);
    if (note.hidden || noteFade) return;
    if (root.isMotionReduced()) {
      note.hidden = true;
      return;
    }
    note.inert = true;
    const fade = note.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: root.readMotionMs('--duration-fast'),
      easing: root.readMotionEase('--ease-standard'),
      fill: 'forwards',
    });
    noteFade = fade;
    fade.finished.then(() => {
      note.hidden = true;
      stopNoteFade();
    }, () => {});
  }

  function stopNoteFade() {
    if (!noteFade) return;
    noteFade.cancel();
    noteFade = null;
    note.inert = false;
  }

  // Asked for again mid-fade, it stays.
  function showNote() {
    stopNoteFade();
    note.hidden = false;
    root.clearTimeout(noteTimer);
    noteTimer = root.setTimeout(closeNote, NOTE_MS);
  }

  function hideByFlick() {
    setHidden(true, 'flick');
    root.AppHaptics.tap();
    showNote();
  }

  // On a computer: the panel closed with no button to say where it went.
  function followPanel() {
    if (root.isMobileView()) return;
    if (isHidden() && !root.RhymesPanel.isOpen()) showNote();
    else closeNote();
  }

  // On a computer Undo goes with the keyboard on it, so the keyboard moves to
  // the button that takes its place. A click (detail 1+) gets no ring.
  function undo(event) {
    closeNote();
    setHidden(false, 'undo');
    root.AppHaptics.tap();
    if (root.isMobileView()) return;
    const focusOptions = { preventScroll: true };
    if (event.detail > 0) focusOptions.focusVisible = false;
    chip.focus(focusOptions);
  }

  function toggleSwitch() {
    closeNote();
    setHidden(!isHidden(), 'switch');
    root.AppHaptics.tap();
    followPanel();
  }

  // Signed out, the switch can't be reached, so a saved choice is dropped. A
  // flick made just before that answer still stands, its Undo showing. Hidden
  // while signed out, then signed in: the choice is kept from here on.
  function followSignIn() {
    if (root.currentUser) {
      if (isHidden()) save(true);
      return;
    }
    if (root.currentUser !== null || !readSaved()) return;
    save(false);
    if (note.hidden) paint(false);
  }

  // ── The flick, where the page draws the button itself ──

  let drag = null;
  let droppedAt = 0;

  function travel() {
    return root.readMotionNumber('--swipe-throw-travel');
  }

  function frameAt(y) {
    const gone = Math.min(1, y / travel());
    return { transform: `translateY(${y}px)`, opacity: String(1 - gone * (1 - FADED)) };
  }

  function play(frames, easeToken) {
    return chip.animate(frames, {
      duration: root.readMotionMs('--duration-base'),
      easing: root.readMotionEase(easeToken),
    }).finished.catch(() => {});
  }

  function clearFrame() {
    chip.style.transform = '';
    chip.style.opacity = '';
  }

  // Capture, so a second finger mid-flick never starts the hold that peeks.
  function onPointerDown(event) {
    if (drag && drag.isMoving) {
      event.stopImmediatePropagation();
      return;
    }
    drag = null;
    if (event.pointerType !== 'touch' || !root.isMobileView() || isHidden()) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, isMoving: false, by: 0 };
  }

  // Judged once, as the finger first passes the slop: only a move clearly
  // down is this flick. By then the hold that peeks is off (rhymes-close.js),
  // and once a peek has begun the lyrics are away, so it isn't one either.
  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const across = event.clientX - drag.x;
    const down = event.clientY - drag.y;
    if (!drag.isMoving) {
      if (Math.hypot(across, down) <= root.readMotionNumber('--touch-slop')) return;
      const isDown = down > Math.abs(across) * root.readMotionNumber('--swipe-sideways');
      if (!isDown || !document.querySelector('.main.show-lyrics')) {
        drag = null;
        return;
      }
      drag.isMoving = true;
    }
    drag.by = Math.max(0, down);
    Object.assign(chip.style, frameAt(drag.by));
  }

  function release(event, isCancelled) {
    const ended = drag;
    if (!ended || event.pointerId !== ended.id) return;
    drag = null;
    if (!ended.isMoving) return;
    droppedAt = event.timeStamp;
    const from = frameAt(ended.by);
    clearFrame();
    if (isCancelled || ended.by < travel()) {
      if (!root.isMotionReduced()) play([from, frameAt(0)], '--ease-pop');
      return;
    }
    if (root.isMotionReduced()) {
      hideByFlick();
      return;
    }
    const drop = root.readMotionNumber('--dismiss-drop');
    play([from, { transform: `translateY(${ended.by + drop}px)`, opacity: '0' }], '--ease-exit').then(hideByFlick);
  }

  // A drag is never a tap, even one let go too early to hide it.
  function onClick(event) {
    if (!droppedAt || event.timeStamp - droppedAt > root.readMotionMs('--duration-after-hold')) return;
    droppedAt = 0;
    event.stopImmediatePropagation();
  }

  chip.addEventListener('pointerdown', onPointerDown, true);
  chip.addEventListener('click', onClick, true);
  chip.addEventListener(NATIVE_FLICK_EVENT, hideByFlick);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerup', event => release(event, false));
  root.addEventListener('pointercancel', event => release(event, true));
  undoBtn.addEventListener('click', undo);
  switchBtn.addEventListener('pointerdown', () => root.AppHaptics.prepareTap());
  switchBtn.addEventListener('click', toggleSwitch);
  document.addEventListener('rhymes-panel-toggled', followPanel);
  document.addEventListener('auth-checked', followSignIn);
  if (readSaved()) paint(true);
})(window);
