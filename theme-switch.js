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
// The circle names the page's two pictures apart (styles.css), so the new
// one sits in its own round window over the old one.
const CIRCLE_CLASS = 'is-theme-circle';
const AFTER_CLASS = 'is-theme-after';
const WINDOW = '::view-transition-image-pair(theme-after)';
const PICTURE = '::view-transition-new(theme-after)';
const FADE_VIEW = '::view-transition-new(root)';
const CIRCLE_PROPERTIES = ['--reveal-x', '--reveal-y', '--reveal-r', '--reveal-w', '--reveal-h'];
// A clip-path circle is redrawn on the main thread in WebKit (bug 185816),
// so on an iPhone it ran at 60 frames a second while the rest of the app
// runs at 120. The circle is a round window that grows by scale instead,
// and the picture in it shrinks by the same amount so the page holds
// still: both are transforms, which run on the compositor. Each frame
// pair is one step bigger than the last; between frames the two scales
// drift apart by at most (2 + k + 1/k) / 4 - 1, 0.04% at this step, under
// half a pixel at the far corner of a phone. Bookkeeping, not a feel.
const CIRCLE_STEP = 1.04;
let revealing = null;

function showState() {
  button.setAttribute('aria-checked', String(window.AppTheme.current() === 'light'));
}

// The middle of the switch's knob, in the viewport, and its own radius:
// the circle starts the size of the knob.
function origin() {
  const rect = (knob || button).getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, start: rect.height / 2 };
}

// The window's scale and the picture's counter-scale, from the knob's size
// to full, as frames at the same offsets. The radius grows evenly along
// the reveal's curve, as a clip-path circle's would.
function circleFrames(start) {
  const grow = [];
  const hold = [];
  for (let scale = start; ; scale = Math.min(1, scale * CIRCLE_STEP)) {
    const offset = (scale - start) / (1 - start);
    grow.push({ offset, transform: `scale(${scale})` });
    hold.push({ offset, transform: `scale(${1 / scale})` });
    if (scale === 1) break;
  }
  return { grow, hold };
}

function playCircle(root, from) {
  // The page's picture is the root's own box. Read from the root, not the
  // picture's styles, which would make the browser work out every style
  // again on the reveal's first frame.
  const { width, height } = root.getBoundingClientRect();
  // Whole pixels: a window placed at a fraction of one left the picture a
  // hair short, and the old page showed down the far edge.
  const x = Math.round(from.x);
  const y = Math.round(from.y);
  const radius = Math.ceil(Math.hypot(Math.max(x, width - x), Math.max(y, height - y)));
  const place = { x, y, r: radius, w: width, h: height };
  for (const [key, value] of Object.entries(place)) root.style.setProperty(`--reveal-${key}`, `${value}px`);
  const { grow, hold } = circleFrames(Math.min(1, Math.max(from.start, 1) / radius));
  const timing = {
    duration: readMotionMs('--duration-theme-reveal'),
    easing: readMotionEase('--ease-theme-reveal'),
    // Held at full until the transition ends, so its last frame can't
    // fall back to the styles' closed window.
    fill: 'forwards',
  };
  root.animate(grow, { ...timing, pseudoElement: WINDOW });
  root.animate(hold, { ...timing, pseudoElement: PICTURE });
}

function playFade(root) {
  root.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: readMotionMs('--duration-theme-fade'),
    easing: readMotionEase('--ease-theme-reveal'),
    pseudoElement: FADE_VIEW,
  });
}

function reveal(theme) {
  const root = document.documentElement;
  if (typeof document.startViewTransition !== 'function' || document.hidden) {
    window.AppTheme.set(theme);
    return;
  }
  const from = origin();
  const isFade = isMotionReduced();
  // A tap mid-reveal pictures the page as it stands, under the old name.
  root.classList.remove(AFTER_CLASS);
  root.classList.add(REVEAL_CLASS);
  root.classList.toggle(CIRCLE_CLASS, !isFade);
  const transition = document.startViewTransition(() => {
    window.AppTheme.setPage(theme);
    root.classList.add(AFTER_CLASS);
  });
  revealing = transition;
  transition.ready.then(() => (isFade ? playFade(root) : playCircle(root, from)), () => {});
  // A second tap mid-reveal skips this one; the last one settles.
  const settle = () => {
    if (revealing !== transition) return;
    revealing = null;
    root.classList.remove(REVEAL_CLASS, CIRCLE_CLASS, AFTER_CLASS);
    for (const property of CIRCLE_PROPERTIES) root.style.removeProperty(property);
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
