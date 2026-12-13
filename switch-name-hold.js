// Press and hold a switch in the phone's bottom bar: the bar shows icons
// alone, so holding one shows its name above it. Letting go hides the name
// and leaves the switch as it was. A quick tap still switches it (app.js).
(function defineSwitchNameHold() {
  'use strict';

  // Longer than a tap, shorter than iOS's own long-press callout. A finger
  // that wanders past the slop before the name shows is scrolling, and a
  // click just after a hold ends is that hold's, not a new tap. In tokens.css.
  const HOLD_TOKEN = '--duration-hold';
  const SLOP_TOKEN = '--touch-slop';
  const AFTER_HOLD_TOKEN = '--duration-after-hold';
  const SWITCH_IDS = ['syllable-toggle', 'rhyme-scheme-toggle', 'internal-rhyme-toggle'];

  const barEl = document.getElementById('bar-switches');
  const nameEl = document.getElementById('switch-name');

  let press = null;
  // The click that follows a hold must not flip the switch.
  let heldUntil = 0;

  // haptics.js may be missing, or older than this file; then nothing plays.
  function feel(moment) {
    const haptics = window.AppHaptics;
    if (haptics && typeof haptics[moment] === 'function') haptics[moment]();
  }

  function showName(buttonEl) {
    nameEl.textContent = buttonEl.title;
    nameEl.style.left = (buttonEl.offsetLeft + buttonEl.offsetWidth / 2) + 'px';
    nameEl.hidden = false;
  }

  function hideName() {
    nameEl.hidden = true;
  }

  function onPointerDown(event) {
    press = null;
    const buttonEl = event.currentTarget;
    // On a computer the same buttons sit under the lyrics with their names.
    if (event.pointerType !== 'touch' || !barEl.contains(buttonEl)) return;
    press = { x: event.clientX, y: event.clientY, isHeld: false };
    // Readies both buzzes this press may end in: the hold's snap and, for a
    // quick tap, the switch's flip (app.js).
    feel('prepareSnap');
    feel('prepareTap');
    press.timer = setTimeout(() => {
      press.isHeld = true;
      feel('snap');
      showName(buttonEl);
    }, readMotionMs(HOLD_TOKEN));
  }

  function onPointerMove(event) {
    if (!press || press.isHeld) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    if (moved > readMotionNumber(SLOP_TOKEN)) cancel();
  }

  function onPointerUp(event) {
    const ended = press;
    press = null;
    if (!ended) return;
    clearTimeout(ended.timer);
    if (!ended.isHeld) return;
    heldUntil = event.timeStamp + readMotionMs(AFTER_HOLD_TOKEN);
    hideName();
  }

  function cancel() {
    if (!press) return;
    clearTimeout(press.timer);
    press = null;
    hideName();
  }

  function onClick(event) {
    if (event.timeStamp > heldUntil) return;
    heldUntil = 0;
    event.stopImmediatePropagation();
  }

  for (const id of SWITCH_IDS) {
    const buttonEl = document.getElementById(id);
    buttonEl.addEventListener('pointerdown', onPointerDown);
    buttonEl.addEventListener('pointermove', onPointerMove);
    buttonEl.addEventListener('pointerup', onPointerUp);
    buttonEl.addEventListener('pointercancel', cancel);
    // Capture, so it runs before app.js's toggle on the same button.
    buttonEl.addEventListener('click', onClick, true);
    // A held press shows the name here, not the system's menu.
    buttonEl.addEventListener('contextmenu', event => {
      if (press) event.preventDefault();
    });
  }
})();
