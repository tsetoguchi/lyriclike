// The phone's rhymes sheet, up and down. It rises to half height over the
// lyrics, so the line being rhymed stays in sight. A drag up on it, or a tap
// on its grip, takes it to full height for every rhyme group; a drag down
// takes it back to half, then away. The rhyme list keeps its own scroll: a
// drag down only moves the sheet once the list is at its top. A drag up on
// the rhymes chip raises the sheet, a long one straight to full height.
// Sideways swipes are tab-swipe.js's; app.js's switchMobileTab raises and
// lowers the sheet.
(function defineRhymesSheet() {
  'use strict';

  const LYRICS_TAB = 'lyrics';
  const RHYMES_TAB = 'rhymes';
  const PHONE_QUERY = '(max-width: 768px)';
  const SHOW_RHYMES_CLASS = 'show-rhymes';
  const FULL_CLASS = 'rhymes-full';
  // Far enough that a tap, or a wobble while reading, never moves the sheet.
  const MIN_DRAG_PX = 40;
  // Clearly up or down: this many times more down than across.
  const UPRIGHT_RATIO = 1.5;
  // A drag up on the chip this long goes past half height to full.
  const LONG_DRAG_PX = 300;

  const SHEET = { DOWN: 'down', HALF: 'half', FULL: 'full' };
  const ON = { CHIP: 'chip', GRIP: 'grip', LIST: 'list' };

  const mainEl = document.querySelector('.main');
  const panelEl = document.getElementById('rhymes-panel');
  const chipEl = document.getElementById('rhymes-chip');
  const gripEl = document.getElementById('rhymes-grabber');
  const listEl = document.getElementById('rhyme-results');
  if (!mainEl || !panelEl || !chipEl || !gripEl) return;

  // Pure: where a finished drag leaves the sheet, or null to leave it be.
  // on is where it began: the chip, the sheet's grip and word row, or its
  // list; listAtTop says the list was scrolled to its top when it began.
  function sheetAfterDrag({ sheet, on, dx, dy, listAtTop }) {
    const isUpright = Math.abs(dy) >= MIN_DRAG_PX && Math.abs(dy) >= Math.abs(dx) * UPRIGHT_RATIO;
    if (!isUpright) return null;
    const isUp = dy < 0;
    if (on === ON.CHIP) {
      if (sheet !== SHEET.DOWN || !isUp) return null;
      return -dy >= LONG_DRAG_PX ? SHEET.FULL : SHEET.HALF;
    }
    if (sheet === SHEET.DOWN) return null;
    if (isUp) return sheet === SHEET.HALF ? SHEET.FULL : null;
    // Reading down the list scrolls it; only at its top does a drag move the sheet.
    if (on === ON.LIST && !listAtTop) return null;
    return sheet === SHEET.FULL ? SHEET.HALF : SHEET.DOWN;
  }

  function isPhone() {
    return window.matchMedia(PHONE_QUERY).matches;
  }

  function currentSheet() {
    if (!mainEl.classList.contains(SHOW_RHYMES_CLASS)) return SHEET.DOWN;
    return mainEl.classList.contains(FULL_CLASS) ? SHEET.FULL : SHEET.HALF;
  }

  function moveSheet(next, via) {
    if (typeof window.switchMobileTab !== 'function') return;
    const isFull = next === SHEET.FULL;
    if (next === SHEET.DOWN) {
      window.switchMobileTab(LYRICS_TAB, via);
      return;
    }
    if (currentSheet() === SHEET.DOWN) window.switchMobileTab(RHYMES_TAB, via);
    mainEl.classList.toggle(FULL_CLASS, isFull);
  }

  function startedOn(target) {
    if (chipEl.contains(target)) return ON.CHIP;
    if (listEl && listEl.contains(target)) return ON.LIST;
    if (panelEl.contains(target)) return ON.GRIP;
    return null;
  }

  let start = null;

  function onTouchStart(event) {
    start = null;
    if (!isPhone() || event.touches.length !== 1) return;
    const on = startedOn(event.target);
    if (!on) return;
    const touch = event.touches[0];
    start = { x: touch.clientX, y: touch.clientY, on, listAtTop: !listEl || listEl.scrollTop <= 0 };
  }

  function onTouchEnd(event) {
    const began = start;
    start = null;
    const touch = event.changedTouches && event.changedTouches[0];
    if (!began || !touch) return;
    const next = sheetAfterDrag({
      sheet: currentSheet(),
      on: began.on,
      dx: touch.clientX - began.x,
      dy: touch.clientY - began.y,
      listAtTop: began.listAtTop,
    });
    if (next) moveSheet(next, 'drag');
  }

  // The grip says what a tap on it does, however the sheet got its height.
  function labelGrip() {
    const isFull = currentSheet() === SHEET.FULL;
    gripEl.setAttribute('aria-label', isFull ? 'Show fewer rhymes' : 'Show more rhymes');
  }

  // A tap on the grip moves between the two heights, as on iOS's own sheets.
  gripEl.addEventListener('click', () => {
    moveSheet(currentSheet() === SHEET.FULL ? SHEET.HALF : SHEET.FULL, 'grip');
  });
  if (window.MutationObserver) {
    new MutationObserver(labelGrip).observe(mainEl, { attributes: true, attributeFilter: ['class'] });
  }
  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchend', onTouchEnd, { passive: true });
  document.addEventListener('touchcancel', () => { start = null; }, { passive: true });

  window.RhymesSheet = { sheetAfterDrag, SHEET, ON };
})();
