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
// The fold's lengths and curve come from tokens.css. done runs once, when
// the slide ends or is stopped; the returned function stops it.
function slideFold({ items, isOpening, done }) {
  const timing = {
    duration: readMotionMs(isOpening ? '--duration-fold-open' : '--duration-fold-close'),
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

// Takes off .is-gliding with the row's own fades held off until the browser
// has seen it go, so the solid colour doesn't fade back to the row's usual
// one: the open page's wash would drop out and fade back in, and its title
// would blink.
function dropGlideLook(el) {
  el.style.transition = 'none';
  el.classList.remove('is-gliding');
  void el.offsetWidth;
  el.style.transition = '';
}

// Fades a list's rows in one after another, top to bottom, or out bottom to
// top, on the compositor, on the fold curve, each drifting a few px from the
// heading's side so the eye has something to follow. The whole wave takes
// the Notebook's fold length, so it lands with the chevron: the rows start
// one stagger step apart over at most half of it, and each fades over the
// rest. A long list spaces its rows evenly across that half instead, so
// the rhythm holds to the last row. Each glide item ({ el, distance }) sits
// below the rows and moves over the whole fold length, up by its distance
// as they fade out or down from there as they fade in, so nothing below
// jumps when the layout changes; it is drawn solid over the rows it passes
// (.is-gliding in styles.css). done runs once, when the last fade ends or
// is stopped; the returned function stops it.
function cascadeFade({ rows, glide = [], isOpening, done }) {
  const length = readMotionMs(isOpening ? '--duration-list-fold-open' : '--duration-list-fold-close');
  const spread = Math.min((rows.length - 1) * readMotionMs('--stagger-list-fold'), length / 2);
  const gap = rows.length > 1 ? spread / (rows.length - 1) : 0;
  const duration = length - spread;
  const away = { opacity: 0, transform: `translateY(${-readMotionNumber('--list-fold-drift')}px)` };
  const shown = { opacity: 1, transform: 'none' };
  const frames = isOpening ? [away, shown] : [shown, away];
  const order = isOpening ? rows : [...rows].reverse();
  const fades = order.map((row, index) => row.animate(frames, {
    duration,
    delay: index * gap,
    easing: readMotionEase('--ease-fold'),
    fill: 'both',
  }));
  const glides = glide.map(({ el, distance }) => {
    el.classList.add('is-gliding');
    const moved = { transform: `translateY(${-distance}px)` };
    const still = { transform: 'none' };
    return el.animate(isOpening ? [moved, still] : [still, moved], {
      duration: length,
      easing: readMotionEase('--ease-fold'),
      fill: 'both',
    });
  });
  const all = [...fades, ...glides];
  let isStopped = false;
  const stop = () => {
    if (isStopped) return;
    isStopped = true;
    for (const animation of all) animation.cancel();
    for (const { el } of glide) dropGlideLook(el);
    done();
  };
  Promise.all(all.map(animation => animation.finished)).then(stop, () => {});
  return stop;
}
