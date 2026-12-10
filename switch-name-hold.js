// Press and hold a switch in the phone's bottom bar: the bar shows icons
// alone, so holding one shows its name above it. Letting go hides the name
// and leaves the switch as it was. A quick tap still switches it (app.js).
(function defineSwitchNameHold() {
  'use strict';

  // Longer than a tap, shorter than iOS's own long-press callout.
  const HOLD_MS = 350;
  // A finger that wanders this far before the name shows is scrolling.
  const SLOP_PX = 10;
  // A click this soon after a hold ends is that hold's, not a new tap.
  const AFTER_HOLD_MS = 500;
  const SWITCH_IDS = ['syllable-toggle', 'rhyme-scheme-toggle', 'internal-rhyme-toggle'];

  const barEl = document.getElementById('bar-switches');
  const nameEl = document.getElementById('switch-name');

  let press = null;
  // The click that follows a hold must not flip the switch.
  let heldUntil = 0;

  // haptics.js may be missing (an older bundle); then nothing plays.
  function feel(moment) {
    if (window.AppHaptics) window.AppHaptics[moment]();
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
    press.timer = setTimeout(() => {
      press.isHeld = true;
      feel('snap');
      showName(buttonEl);
    }, HOLD_MS);
  }

  function onPointerMove(event) {
    if (!press || press.isHeld) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    if (moved > SLOP_PX) cancel();
  }

  function onPointerUp(event) {
    const ended = press;
    press = null;
    if (!ended) return;
    clearTimeout(ended.timer);
    if (!ended.isHeld) return;
    heldUntil = event.timeStamp + AFTER_HOLD_MS;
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
