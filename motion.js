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

// A plain number token: a share, a speed in px per ms, a length in px (the
// unit dropped), or a time in ms. Read once and kept, since springs and drags
// ask for these every frame, and nothing changes them after the page loads.
const motionNumbers = new Map();
function readMotionNumber(token) {
  if (motionNumbers.has(token)) return motionNumbers.get(token);
  const value = readMotionToken(token);
  const number = /\ds$/.test(value) ? readMotionMs(token) : parseFloat(value);
  if (!Number.isFinite(number)) throw new Error(`${token} is not a number in tokens.css`);
  motionNumbers.set(token, number);
  return number;
}

// An easing token, as the curve the Web Animations API takes.
function readMotionEase(token) {
  return readMotionToken(token);
}

function isMotionReduced() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Folds a group the way iOS does, on the compositor so it keeps the
// screen's full rate (120 a second on newer iPhones; a height animation is
// held to 60). Nothing changes size: the items below the group glide up
// over its rows as it folds, or down off them as it unfolds, each by its
// own distance in px. They need a solid background to hide what they pass.
// The fold's lengths and curve come from tokens.css: a rhyme group's fold
// lengths, or with isList the Notebook's, one step quicker. done runs once,
// when the slide ends or is stopped; the returned function stops it.
function slideFold({ items, isOpening, isList = false, done }) {
  const prefix = isList ? '--duration-list-fold-' : '--duration-fold-';
  const timing = {
    duration: readMotionMs(prefix + (isOpening ? 'open' : 'close')),
    easing: readMotionEase('--ease-fold'),
    fill: 'both',
  };
  const slides = items.map(({ el, distance }) => {
    const frames = [{ transform: `translateY(${-distance}px)` }, { transform: 'none' }];
    if (!isOpening) frames.reverse();
    return el.animate(frames, timing);
  });
  let isStopped = false;
  const stop = () => {
    if (isStopped) return;
    isStopped = true;
    for (const slide of slides) slide.cancel();
    done();
  };
  Promise.all(slides.map(slide => slide.finished)).then(stop, () => {});
  return stop;
}
