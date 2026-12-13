// The account menu's "Light mode" switch. theme-boot.js already picked the
// theme before the first paint; this only shows it and changes it.

const button = document.getElementById('theme-toggle-btn');

function showState() {
  button.setAttribute('aria-checked', String(window.AppTheme.current() === 'light'));
}

function toggle() {
  const next = window.AppTheme.current() === 'light' ? 'dark' : 'light';
  window.AppTheme.set(next);
  showState();
  // The light tap the system's own switches play (haptics.js).
  if (window.AppHaptics) window.AppHaptics.tap();
}

// Readied as the finger touches, the tap plays the moment the click lands.
function readyTap() {
  const haptics = window.AppHaptics;
  if (haptics && typeof haptics.prepareTap === 'function') haptics.prepareTap();
}

if (button && window.AppTheme) {
  button.addEventListener('pointerdown', readyTap);
  button.addEventListener('click', toggle);
  // With no choice saved, the theme follows the system, so the switch does too.
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', showState);
  showState();
}
