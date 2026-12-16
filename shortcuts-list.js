// The list of keyboard shortcuts, opened from the Shortcuts link at the foot
// of the notebook (signed out), the Settings menu row (signed in), or with
// Ctrl/⌘ + / (keyboard-shortcuts.js). It is built from the shared popup
// parts and opens and closes the way dialog.js does, so it moves like every
// other popup.
(function exposeShortcutsList(root) {
  'use strict';

  const doc = root.document;
  const FOCUS_DELAY_MS = 50;
  // The overlay's fade out in styles.css, waited out before it is hidden.
  const CLOSE_FADE_TOKEN = '--duration-base';
  const OPEN_CLASS = 'open';
  const MAC_MOD = '⌘';

  const overlay = doc.getElementById('shortcuts-overlay');
  // A cached page from before the list has no popup to open.
  if (!overlay) return;
  const panel = doc.getElementById('shortcuts-panel');
  const closeButton = doc.getElementById('shortcuts-close');
  const openers = doc.querySelectorAll('[data-shortcuts-open]');
  const accountButton = doc.getElementById('account-settings-btn');

  // Where focus was before the list opened, so a keyboard user lands back
  // there, mid-line if they were writing.
  let returnTo = null;

  if (/Mac|iPhone|iPad/.test(root.navigator.platform || '')) {
    for (const key of overlay.querySelectorAll('kbd[data-mod]')) key.textContent = MAC_MOD;
  }

  function isOpen() {
    return overlay.classList.contains(OPEN_CLASS);
  }

  // Opened from the Settings menu, the menu closes first, as it does for
  // Send feedback, and focus comes back to the button that opens the menu.
  function openFromButton(e) {
    const fromMenu = e.currentTarget.closest('.account-menu, #account-menu');
    if (fromMenu && typeof root.closeAccountMenu === 'function') root.closeAccountMenu();
    open(fromMenu ? accountButton : e.currentTarget);
  }

  function open(from) {
    if (isOpen()) return;
    returnTo = from || doc.activeElement;
    overlay.hidden = false;
    overlay.classList.add(OPEN_CLASS);
    setTimeout(() => panel.focus(), FOCUS_DELAY_MS);
  }

  function close() {
    if (!isOpen()) return;
    overlay.classList.remove(OPEN_CLASS);
    // Wait out the fade before taking it out of the page entirely.
    setTimeout(() => {
      if (!isOpen()) overlay.hidden = true;
    }, readMotionMs(CLOSE_FADE_TOKEN));
    if (returnTo && returnTo.isConnected && typeof returnTo.focus === 'function') returnTo.focus();
    returnTo = null;
  }

  function toggle() {
    if (isOpen()) close();
    else open();
  }

  for (const button of openers) button.addEventListener('click', openFromButton);
  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', e => {
    if (e.target === overlay) close();
  });
  overlay.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });

  root.ShortcutsList = { open, close, toggle, isOpen };
})(this);
