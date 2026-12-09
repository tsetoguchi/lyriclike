// The motion tokens in tokens.css, for scripts that time something to a CSS
// transition: a wait for a fade to end, or an animation played from JS.
// Reading the token means a change in tokens.css moves both at once.

const MOTION_MS_PER_SECOND = 1000;

function readMotionToken(token) {
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim();
}

// A duration token such as "0.15s" or "20ms", in milliseconds.
function readMotionMs(token) {
  const value = readMotionToken(token);
  const amount = parseFloat(value) || 0;
  return value.endsWith('ms') ? amount : amount * MOTION_MS_PER_SECOND;
}

// An easing token, as the curve the Web Animations API takes.
function readMotionEase(token) {
  return readMotionToken(token);
}

function isMotionReduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
