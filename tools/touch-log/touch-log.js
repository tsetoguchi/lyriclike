// TEMPORARY: walks through the swipes to record and sends each one, every
// touchmove's x and timeStamp, to tools/touch-log/server.mjs. Added to the
// page only by that server, and only with ?touchlog.
(function touchLog() {
  'use strict';

  const OPEN = 'open';
  const SHUT = 'shut';
  // Each step: name, what to do, and the end the swiper means. Back and a
  // redo saves over the last take.
  const STEPS = [
    ['slow-open-far', 'From the left edge, drag SLOWLY to past the middle, then lift.', OPEN],
    ['slow-open-short', 'From the left edge, drag SLOWLY to about a quarter, then lift.', SHUT],
    ['medium-open', 'From the left edge, an everyday swipe open.', OPEN],
    ['fast-open', 'From the left edge, a FAST short flick right.', OPEN],
    ['slow-then-flick-open', 'From the left edge, drag slowly to a quarter, then FLICK right.', OPEN],
    ['fast-then-stop-open-far', 'From the left edge, drag fast past the middle, STOP, hold, lift.', OPEN],
    ['fast-then-stop-open-short', 'From the left edge, drag fast to a quarter, STOP, hold, lift.', SHUT],
    ['slow-close-far', 'On the open sidebar, drag left SLOWLY past the middle, then lift.', SHUT],
    ['slow-close-short', 'On the open sidebar, drag left SLOWLY a quarter, then lift.', OPEN],
    ['medium-close', 'On the open sidebar, an everyday swipe shut.', SHUT],
    ['fast-close', 'On the open sidebar, a FAST short flick left.', SHUT],
    ['slow-then-flick-close', 'On the open sidebar, drag left slowly a quarter, then FLICK left.', SHUT],
    ['fast-then-stop-close-far', 'On the open sidebar, drag left fast past the middle, STOP, hold, lift.', SHUT],
    ['fast-then-stop-close-short', 'On the open sidebar, drag left fast a quarter, STOP, hold, lift.', OPEN],
  ];
  // Long enough for the spring to come to rest before the result is read.
  const SETTLE_WAIT_MS = 900;
  // Fewer moves than this was a tap, not a swipe.
  const MIN_MOVES = 3;

  let stepIndex = 0;
  let touch = null;

  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 56px);transform:translateX(-50%);'
    + 'z-index:2147483647;width:300px;padding:10px 12px;border-radius:12px;background:#222;color:#fff;'
    + 'font:13px/1.35 -apple-system,sans-serif;pointer-events:none;opacity:.92';
  const text = document.createElement('div');
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;gap:8px;margin-top:8px;pointer-events:auto';
  for (const [label, action] of [['Back', () => move(-1)], ['Skip', () => move(1)]]) {
    const button = document.createElement('button');
    button.textContent = label;
    button.style.cssText = 'flex:1;padding:6px;border-radius:8px;border:0;background:#444;color:#fff;font:inherit';
    button.addEventListener('click', action);
    buttons.append(button);
  }
  panel.append(text, buttons);
  document.body.append(panel);

  function show(note = '') {
    if (stepIndex >= STEPS.length) {
      text.textContent = 'All done. Thank you! You can close this tab.';
      return;
    }
    const [name, how, meant] = STEPS[stepIndex];
    text.innerHTML = `<b>${stepIndex + 1}/${STEPS.length} ${name}</b><br>${how}<br>`
      + `Meant: <b>${meant}</b>${note ? `<br><span style="color:#fc6">${note}</span>` : ''}`;
  }

  function move(by) {
    stepIndex = Math.max(0, Math.min(STEPS.length, stepIndex + by));
    show();
  }

  function isOpen() {
    return document.body.classList.contains('sidebar-open');
  }

  document.addEventListener('touchstart', event => {
    if (event.touches.length !== 1 || panel.contains(event.target)) {
      touch = null;
      return;
    }
    const first = event.touches[0];
    touch = {
      t0: event.timeStamp, startX: first.clientX, y: first.clientY, wasOpen: isOpen(),
      width: document.getElementById('sidebar').offsetWidth, moves: [],
    };
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', event => {
    if (!touch) return;
    const point = event.touches[0];
    touch.moves.push({ x: point.clientX, t: +(event.timeStamp - touch.t0).toFixed(2) });
  }, { capture: true, passive: true });

  document.addEventListener('touchend', event => {
    const ended = touch;
    touch = null;
    if (!ended || ended.moves.length < MIN_MOVES || stepIndex >= STEPS.length) return;
    const [name, , meant] = STEPS[stepIndex];
    const isOpening = name.includes('-open');
    if (ended.wasOpen === isOpening) {
      show(`That started ${ended.wasOpen ? 'open' : 'shut'}; this one needs it ${isOpening ? 'shut' : 'open'} first.`);
      return;
    }
    const point = event.changedTouches[0];
    const end = { x: point.clientX, t: +(event.timeStamp - ended.t0).toFixed(2) };
    setTimeout(() => {
      const swipe = {
        name, source: 'iphone', recorded: new Date().toISOString(),
        width: ended.width, wasOpen: ended.wasOpen, startX: ended.startX, y: ended.y,
        expectOpen: meant === OPEN, resultOpen: isOpen(), moves: ended.moves, end,
      };
      fetch('/touch-log', { method: 'POST', body: JSON.stringify(swipe) });
      const isRight = swipe.resultOpen === swipe.expectOpen;
      stepIndex += 1;
      show(isRight ? '' : `Last one came to ${swipe.resultOpen ? 'open' : 'shut'}, not ${meant}. Saved anyway.`);
    }, SETTLE_WAIT_MS);
  }, { capture: true, passive: true });

  show();
})();
