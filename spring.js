// The release spring the phone's swipes share: the sidebar (sidebar-swipe.js)
// and the rhymes (tab-swipe.js) follow the finger, and let go they spring to
// whichever end the finger was throwing them toward, starting at the
// finger's own speed, like iOS's edge swipe. One spring, so they feel alike.
// Grabbed while it still moves, a spring stops where it is.
(function defineSpring(root) {
  'use strict';

  // The finger's speed at release is read from its last moves only: a slow
  // drag ending in a flick is a flick, and a fast one that stopped is still.
  const VELOCITY_WINDOW_MS = 100;
  // Let go faster than this, in px per ms, a swipe was thrown and goes the
  // way it was thrown, as an iOS paging scroll view does. Slower, the finger
  // was coming to rest, so it settles at the nearer end. Recorded on the
  // owner's iPhone (test/fixtures/swipe-feel): flicks let go at 0.96 or more,
  // a hand easing off still drifts at up to 0.21, which used to coast a
  // nudge over the middle; a steady everyday drag runs at about 0.5.
  const FLICK_PX_PER_MS = 0.4;
  // Critically damped, so it never bounces, and takes about this long to
  // swing most of the way. Fit to iPhone Mail's tap into a message, recorded
  // frame by frame: it settles in about 240ms, and this stays within 2% of
  // its curve the whole way (spring-fit, 2026-12-13). At 350 ours took 325.
  const SPRING_RESPONSE_MS = 290;
  const SPRING_STIFFNESS = (2 * Math.PI) / SPRING_RESPONSE_MS;
  // Close enough to call it resting, in px and px per ms.
  const REST_PX = 0.5;
  const REST_PX_PER_MS = 0.02;
  // Let go, the spring is handed to the compositor as keyframes this far
  // apart (one per frame at 120 a second), so a busy page can't freeze it.
  // Played by script one frame at a time, a task of a few frames on the main
  // thread held it still and then it jumped to catch up.
  const KEYFRAME_STEP_MS = 1000 / 120;
  // A spring longer than this is cut off at its target.
  const MAX_SPRING_MS = 2000;
  // UIScrollView's rubber band: pulled past an end, it gives less and less.
  const RUBBER_BAND = 0.55;

  // Pure: the finger's speed in px per ms as it let go at endTime, a straight
  // line fitted through the samples ({ x, t }) of the last moments. A finger
  // that stopped first has no samples left in the window, so no speed.
  function releaseVelocity(samples, endTime) {
    const recent = samples.filter(sample => sample.t >= endTime - VELOCITY_WINDOW_MS);
    if (recent.length < 2) return 0;
    const meanT = recent.reduce((sum, sample) => sum + sample.t, 0) / recent.length;
    const meanX = recent.reduce((sum, sample) => sum + sample.x, 0) / recent.length;
    let spread = 0;
    let together = 0;
    for (const sample of recent) {
      spread += (sample.t - meanT) ** 2;
      together += (sample.t - meanT) * (sample.x - meanX);
    }
    return spread > 0 ? together / spread : 0;
  }

  // Pure: whether a release at this speed is a throw.
  function isFlick(velocity) {
    return Math.abs(velocity) >= FLICK_PX_PER_MS;
  }

  // Pure: of two ends, the one a swipe let go here comes to rest at: the
  // way it was thrown, or at rest the nearer one.
  function restingEnd({ from, velocity, ends: [first, second] }) {
    if (isFlick(velocity)) return velocity < 0 ? Math.min(first, second) : Math.max(first, second);
    return Math.abs(from - first) <= Math.abs(from - second) ? first : second;
  }

  // Pure: how far a pull of `over` past an end shows.
  function rubberBand(over, span) {
    return (1 - 1 / ((over * RUBBER_BAND) / span + 1)) * span;
  }

  // Pure: the spring's place and speed elapsedMs after leaving `from` at
  // `velocity` for `to`. At 0 it is exactly where and as fast as the finger.
  function springAt({ from, to, velocity, elapsedMs }) {
    const t = Math.max(0, elapsedMs);
    const start = from - to;
    const pull = velocity + SPRING_STIFFNESS * start;
    const decay = Math.exp(-SPRING_STIFFNESS * t);
    return {
      offset: to + (start + pull * t) * decay,
      velocity: (velocity - SPRING_STIFFNESS * pull * t) * decay,
    };
  }

  function isSpringResting(moving, to) {
    return Math.abs(moving.offset - to) < REST_PX && Math.abs(moving.velocity) < REST_PX_PER_MS;
  }

  // Pure: the spring's offsets every stepMs from its start to rest, the last
  // one exactly its target.
  function springPath({ from, to, velocity, stepMs = KEYFRAME_STEP_MS }) {
    const path = [];
    for (let t = 0; t < MAX_SPRING_MS; t += stepMs) {
      const moving = springAt({ from, to, velocity, elapsedMs: t });
      if (isSpringResting(moving, to)) break;
      path.push(moving.offset);
    }
    path.push(to);
    return path;
  }

  // Each layer is { el, frameAt(offset) }, frameAt giving the inline style
  // (one property) the element shows at that offset.
  function paintLayers(layers, at) {
    for (const { el, frameAt } of layers) Object.assign(el.style, frameAt(at));
  }

  // Springs the layers from `from` to `to`, starting at `velocity`, and calls
  // onRest once there. The whole spring goes at once as keyframes the
  // compositor plays on its own, the way iOS hands a released swipe to Core
  // Animation. The keyframes are the spring's own curve, so no easing is
  // named: the default runs straight between them, and this close together
  // that is the curve. Without Element.animate it steps by frame instead.
  // Returns a handle: offsetNow(), velocityNow(), stop() holds it where it
  // is and returns that offset, release() lets go of the keyframes once the
  // caller has put its own styles in place.
  function start({ from, to, velocity, layers, onRest }) {
    const moving = { from, to, velocity, slides: null, frame: 0, offset: from, isStopped: false };
    const handle = {
      to,
      offsetNow() {
        return handle.stateNow().offset;
      },
      // Its speed now, in px/ms, so a spring sent somewhere else mid-way
      // carries on at it instead of stopping dead.
      velocityNow() {
        return handle.stateNow().velocity;
      },
      stateNow() {
        if (!moving.slides) return { offset: moving.offset, velocity: moving.velocity };
        const elapsedMs = Number(moving.slides[0].currentTime) || 0;
        return springAt({ from, to, velocity, elapsedMs });
      },
      // Safari starts a CSS slide from the style it last worked out, not from
      // where the compositor had the element, so it is made to work out this
      // spot now: else a slide started mid-spring came from the spring's end.
      stop() {
        const at = handle.offsetNow();
        moving.isStopped = true;
        cancelAnimationFrame(moving.frame);
        if (moving.slides) {
          paintLayers(layers, at);
          for (const slide of moving.slides) slide.cancel();
          for (const { el, frameAt } of layers) getComputedStyle(el)[Object.keys(frameAt(at))[0]];
        }
        return at;
      },
      release() {
        if (moving.slides) for (const slide of moving.slides) slide.cancel();
      },
    };
    const rest = () => {
      if (!moving.isStopped) onRest();
    };
    if (typeof layers[0].el.animate !== 'function') {
      const startedAt = performance.now();
      const step = now => {
        const at = springAt({ from, to, velocity, elapsedMs: now - startedAt });
        if (isSpringResting(at, to)) {
          rest();
          return;
        }
        moving.offset = at.offset;
        moving.velocity = at.velocity;
        paintLayers(layers, at.offset);
        moving.frame = requestAnimationFrame(step);
      };
      moving.frame = requestAnimationFrame(step);
      return handle;
    }
    const path = springPath({ from, to, velocity });
    if (path.length < 2) {
      moving.offset = to;
      rest();
      return handle;
    }
    const timing = { duration: (path.length - 1) * KEYFRAME_STEP_MS, fill: 'forwards' };
    moving.slides = layers.map(({ el, frameAt }) => el.animate(path.map(frameAt), timing));
    // Underneath, the inline style waits at the end. Safari starts a later CSS
    // slide from that style, not from where the compositor had it, so left at
    // the release spot it snapped back there as the spring ended.
    paintLayers(layers, to);
    moving.slides[0].finished.then(rest, () => {});
    return handle;
  }

  root.Spring = {
    releaseVelocity, isFlick, restingEnd, rubberBand, springAt, springPath, paintLayers, start,
  };
})(window);
