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

if (button && window.AppTheme) {
  button.addEventListener('click', toggle);
  // With no choice saved, the theme follows the system, so the switch does too.
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', showState);
  showState();
}
