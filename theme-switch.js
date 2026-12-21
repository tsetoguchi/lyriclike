// The account menu's "Light mode" switch. theme-boot.js already picked the
// theme before the first paint; this only shows it and changes it.
//
// A tap fades the new theme in over a still picture of the old one. Only
// its opacity moves, which the phone's graphics chip plays on its own, so
// it stays smooth (the circle that grew from the switch, 1.58-1.60, clipped
// a new shape every frame and stuttered on the phone). Apple's parts (glass
// bar, glass buttons, clock) change as it ends, together. A fade moves
// nothing, so Reduce Motion gets it too. A browser without view
// transitions gets the instant change, and so do system and sign-in
// changes, with no one watching them (theme-boot.js).

const button = document.getElementById('theme-toggle-btn');
const FADE_CLASS = 'is-theme-fading';
const NEW_VIEW = '::view-transition-new(root)';
let fading = null;

// A tap passes the theme it chose: the fade saves it only once the old
// page's picture is taken, so reading it back at once gave the old theme
// and the switch showed the opposite of the page.
function showState(theme = window.AppTheme.current()) {
  button.setAttribute('aria-checked', String(theme === 'light'));
}

function fade(theme) {
  const root = document.documentElement;
  if (typeof document.startViewTransition !== 'function' || document.hidden) {
    window.AppTheme.set(theme);
    return;
  }
  root.classList.add(FADE_CLASS);
  const transition = document.startViewTransition(() => window.AppTheme.setPage(theme));
  fading = transition;
  transition.ready.then(() => {
    root.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: readMotionMs('--duration-theme-fade'),
      easing: readMotionEase('--ease-theme-fade'),
      pseudoElement: NEW_VIEW,
    });
  }, () => {});
  // A second tap mid-fade skips this one; the last one settles.
  const settle = () => {
    if (fading !== transition) return;
    fading = null;
    root.classList.remove(FADE_CLASS);
    window.AppTheme.settleNative();
  };
  transition.finished.then(settle, settle);
}

function toggle() {
  // From the switch, not the saved theme: a second tap mid-fade comes
  // before the first one's theme is saved.
  const next = button.getAttribute('aria-checked') === 'true' ? 'dark' : 'light';
  fade(next);
  showState(next);
  // The light tap the system's own switches play (haptics.js).
  window.AppHaptics.tap();
}

// Readied as the finger touches, the tap plays the moment the click lands.
function readyTap() {
  window.AppHaptics.prepareTap();
}

if (button && window.AppTheme) {
  button.addEventListener('pointerdown', readyTap);
  button.addEventListener('click', toggle);
  // With no choice saved, the theme follows the system, so the switch does too.
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => showState());
  showState();
}
