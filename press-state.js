// A finger on a button shows at once: the button gets .is-pressing while
// the finger is down, and styles.css decides how it looks (glass grows and
// lights up, rows take a wash; tokens.css says why). Apple: "Always include a
// press state for a custom button. Without a press state, a button can feel
// unresponsive." Touch only: a mouse already has hover.
//
// A finger that wanders off is scrolling, not pressing, so the press lets
// go, the same distance the hold scripts use (rhymes-close.js,
// switch-name-hold.js). The end of a press is heard on the window: a held
// button can hide under the finger (the rhymes chip opens the rhymes), and
// the touch events keep coming after their target hides.
(function definePressState(root) {
  'use strict';

  const PRESSING_CLASS = 'is-pressing';
  const PRESSABLE = [
    '.rhymes-chip',
    '.bar-switches > .toggle-btn',
    '.bar-places > .toggle-btn',
    '.rhymes-close-btn',
    '.invite-btn-panel',
    '.page-meta .toggle-btn:not(.sign-in-btn-phone)',
    // The sign-in buttons, the Invite sheet Share and the field buttons (Add, Copy): plain, not glass, so they only dim.
    '.auth-body .apple-btn',
    '.auth-body .google-btn',
    '.auth-body .toggle-btn',
    '#invite-share',
    '#share-submit',
    '#invite-copy',
    '#dialog-actions .toggle-btn',
    '#share-leave',
    '.account-photo-choice',
    // Glass buttons an extension marks, such as on the versions screens.
    '[data-glass-press]',
    '.rhyme-word',
    '.lyrics-list-item',
    '.sidebar-item',
    // The account button. On a phone its capsule sinks (styles.css).
    '.account-avatar',
  ].join(', ');
  const SLOP_TOKEN = '--touch-slop';

  let press = null;

  function release() {
    if (!press) return;
    press.el.classList.remove(PRESSING_CLASS);
    press = null;
  }

  function onPointerDown(event) {
    release();
    if (event.pointerType !== 'touch' || !event.target || !event.target.closest) return;
    const el = event.target.closest(PRESSABLE);
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    el.classList.add(PRESSING_CLASS);
    press = { el, id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function onPointerMove(event) {
    if (!press || event.pointerId !== press.id) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > readMotionNumber(SLOP_TOKEN)) release();
  }

  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('pointermove', onPointerMove, true);
  document.addEventListener('scroll', release, true);
  for (const type of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) {
    root.addEventListener(type, release, true);
  }
})(this);
