// The list of keyboard shortcuts, opened from the Shortcuts link at the foot
// of the notebook or with Ctrl/⌘ + / (keyboard-shortcuts.js). It is built
// from the shared popup parts and opens and closes the way dialog.js does,
// so it moves like every other popup.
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
  const opener = doc.getElementById('shortcuts-open');

  // Where focus was before the list opened, so a keyboard user lands back
  // there, mid-line if they were writing.
  let returnTo = null;

  if (/Mac|iPhone|iPad/.test(root.navigator.platform || '')) {
    for (const key of overlay.querySelectorAll('kbd[data-mod]')) key.textContent = MAC_MOD;
  }

  function isOpen() {
    return overlay.classList.contains(OPEN_CLASS);
  }

  function open() {
    if (isOpen()) return;
    returnTo = doc.activeElement;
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

  if (opener) opener.addEventListener('click', open);
  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', e => {
    if (e.target === overlay) close();
  });
  overlay.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });

  root.ShortcutsList = { open, close, toggle, isOpen };
})(this);
