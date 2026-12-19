// The account menu's "Light mode" switch. theme-boot.js already picked the
// theme before the first paint; this only shows it and changes it.
//
// A tap grows the new theme out of the switch over a picture of the old one,
// as a plain round edge (no gradient, no blur): the light comes on from the
// thing that was touched. Apple's parts (glass bar, glass buttons, clock)
// change once it has crossed the screen, together. Reduce Motion gets a
// fade instead; a browser without view transitions gets the instant change.
// A system or sign-in change has no tap to grow from, and no one watching
// it happen, so it stays instant (theme-boot.js).

const button = document.getElementById('theme-toggle-btn');
const knob = button && button.querySelector('.account-menu-switch');
const REVEAL_CLASS = 'is-theme-revealing';
const NEW_VIEW = '::view-transition-new(root)';
let revealing = null;

function showState() {
  button.setAttribute('aria-checked', String(window.AppTheme.current() === 'light'));
}

// The middle of the switch's knob, in the viewport.
function origin() {
  const rect = (knob || button).getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

// From nothing at the knob to a circle that reaches the farthest corner.
function circleFrames({ x, y }) {
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  return [
    { clipPath: `circle(0px at ${x}px ${y}px)` },
    { clipPath: `circle(${radius}px at ${x}px ${y}px)` },
  ];
}

function reveal(theme) {
  const root = document.documentElement;
  if (typeof document.startViewTransition !== 'function' || document.hidden) {
    window.AppTheme.set(theme);
    return;
  }
  const from = origin();
  root.classList.add(REVEAL_CLASS);
  const transition = document.startViewTransition(() => window.AppTheme.setPage(theme));
  revealing = transition;
  transition.ready.then(() => {
    const isFade = isMotionReduced();
    root.animate(isFade ? [{ opacity: 0 }, { opacity: 1 }] : circleFrames(from), {
      duration: readMotionMs(isFade ? '--duration-theme-fade' : '--duration-theme-reveal'),
      easing: readMotionEase('--ease-theme-reveal'),
      pseudoElement: NEW_VIEW,
    });
  }, () => {});
  // A second tap mid-reveal skips this one; the last one settles.
  const settle = () => {
    if (revealing !== transition) return;
    revealing = null;
    root.classList.remove(REVEAL_CLASS);
    window.AppTheme.settleNative();
  };
  transition.finished.then(settle, settle);
}

function toggle() {
  const next = window.AppTheme.current() === 'light' ? 'dark' : 'light';
  reveal(next);
  showState();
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
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', showState);
  showState();
}
