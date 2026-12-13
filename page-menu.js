// The menu a long press on a sidebar page opens on touch screens, where the
// row's own buttons are hidden: Share, Rename and Delete (or Leave) in one
// place. Loads before storage.js, which hands each row to watchForHold.
// The finger that opened it can slide on to an item and let go there to pick
// it; let go anywhere else and the menu stays open for a tap.
(function initPageMenu() {
  'use strict';

  // The same hold as the phone's other buttons (tokens.css), so every hold
  // feels alike.
  const HOLD_TOKEN = '--duration-hold';
  // A finger drifting past the slop is scrolling the list, not holding.
  const SLOP_TOKEN = '--touch-slop';
  const TOUCH = 'touch';
  const PICKING_CLASS = 'is-picking';
  // The overlay's fade out in styles.css, waited out before it is hidden.
  const CLOSE_FADE_TOKEN = '--duration-base';
  const ROW_GAP_PX = 4;
  const ROW_INSET_PX = 12;
  const EDGE_GAP_PX = 16;
  const LEAVE_LABEL = 'Leave';
  const TRASH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  const LEAVE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/></svg>';

  const byId = id => document.getElementById(id);

  // haptics.js may be missing, or older than this file; then nothing plays.
  function feel(moment) {
    const haptics = window.AppHaptics;
    if (haptics && typeof haptics[moment] === 'function') haptics[moment]();
  }

  function hasMovedTooFar(start, event) {
    return Math.hypot(event.clientX - start.x, event.clientY - start.y) > readMotionNumber(SLOP_TOKEN);
  }

  // iOS never sends contextmenu for a long press, so a timer finds the hold;
  // Android may send it first, and then it opens the menu instead. A touch
  // stays with the element it began on, so the row keeps hearing the finger
  // as it slides over the menu.
  function watchForHold(row, onHold) {
    let timer = null;
    let start = null;
    let isTouch = false;
    let isHeld = false;
    // True from the hold until the finger lifts: it is picking an item.
    let isSliding = false;
    let picking = null;
    const cancel = () => { clearTimeout(timer); timer = null; };

    function markPicking(item) {
      if (picking === item) return;
      if (picking) picking.classList.remove(PICKING_CLASS);
      if (item) item.classList.add(PICKING_CLASS);
      // A tick each time the finger slides onto another item.
      if (item) feel('tick');
      picking = item;
    }

    function endSlide() {
      const picked = picking;
      markPicking(null);
      isSliding = false;
      feel('endTicks');
      return picked;
    }

    const hold = () => {
      cancel();
      if (isHeld) return;
      isHeld = true;
      isSliding = true;
      swallowLiftClick();
      // The snap lands with the menu, as the press gives way to it.
      feel('snap');
      onHold();
    };

    row.addEventListener('pointerdown', event => {
      isTouch = event.pointerType === TOUCH;
      isHeld = false;
      isSliding = false;
      if (!isTouch) return;
      start = { x: event.clientX, y: event.clientY };
      // Readies the ticks and the snap now, so each plays at once.
      feel('startTicks');
      feel('prepareSnap');
      timer = setTimeout(hold, readMotionMs(HOLD_TOKEN));
    });
    row.addEventListener('pointermove', event => {
      if (isSliding) markPicking(itemAt(event.clientX, event.clientY));
      else if (timer && hasMovedTooFar(start, event)) cancel();
    });
    row.addEventListener('pointerup', () => {
      cancel();
      if (!isTouch) return;
      const picked = isSliding ? endSlide() : null;
      if (!isHeld) feel('endTicks');
      if (picked) pickItem(picked);
    });
    row.addEventListener('pointercancel', () => {
      cancel();
      if (isSliding) endSlide();
      else if (isTouch) feel('endTicks');
    });
    // While sliding, the finger is choosing, so the list under it must not
    // scroll away. Not passive, or it couldn't stop the scroll.
    row.addEventListener('touchmove', event => {
      if (isSliding && event.cancelable) event.preventDefault();
    }, { passive: false });
    row.addEventListener('contextmenu', event => {
      if (!isTouch) return;
      event.preventDefault();
      hold();
    });
  }

  function swallowClick(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  // The finger lifting after a hold sends a click, which would open the page
  // or land on the menu's backdrop and shut it. Android may send none, so the
  // next touch takes the trap away before its own click.
  function swallowLiftClick() {
    document.addEventListener('click', swallowClick, { capture: true, once: true });
    document.addEventListener('pointerdown', () => {
      document.removeEventListener('click', swallowClick, { capture: true });
    }, { capture: true, once: true });
  }

  const overlay = byId('page-menu-overlay');
  let menuActions = null;
  let heldRow = null;

  // The open menu's item under a point, or null.
  function itemAt(x, y) {
    if (!overlay.classList.contains('open')) return null;
    const el = document.elementFromPoint(x, y);
    const item = el && el.closest('.page-menu-item');
    return item && overlay.contains(item) && !item.hidden ? item : null;
  }

  // Runs the item's action straight away: a click sent to it would be eaten
  // by the trap set for the lifting finger's own click.
  function pickItem(item) {
    if (item.dataset.action) runMenuAction(item.dataset.action);
    else if (item.dataset.extra !== undefined) runExtraAction(Number(item.dataset.extra));
  }

  function closePageMenu() {
    overlay.classList.remove('open');
    setTimeout(() => { if (!overlay.classList.contains('open')) overlay.hidden = true; }, readMotionMs(CLOSE_FADE_TOKEN));
    if (heldRow) heldRow.classList.remove('is-held');
    heldRow = null;
    menuActions = null;
  }

  // Under the row when it fits, above it near the bottom of the screen, and
  // growing out of whichever edge touches the row.
  function placeMenu(menu, row) {
    const rowBox = row.getBoundingClientRect();
    const height = menu.offsetHeight;
    const fitsBelow = rowBox.bottom + ROW_GAP_PX + height <= innerHeight - EDGE_GAP_PX;
    const top = fitsBelow
      ? rowBox.bottom + ROW_GAP_PX
      : Math.max(EDGE_GAP_PX, rowBox.top - ROW_GAP_PX - height);
    menu.style.top = `${top}px`;
    menu.style.left = `${rowBox.left + ROW_INSET_PX}px`;
    menu.style.transformOrigin = fitsBelow ? 'top left' : 'bottom left';
  }

  function buildExtraItem(extra, index) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'page-menu-item';
    button.setAttribute('role', 'menuitem');
    button.dataset.extra = String(index);
    button.innerHTML = extra.icon;
    button.appendChild(document.createTextNode(extra.label));
    return button;
  }

  function fillExtraItems(extras) {
    const slot = byId('page-menu-extra');
    // A cached page from before extras has no slot: the menu works without.
    if (!slot) return;
    slot.replaceChildren(...extras.map(buildExtraItem));
  }

  // actions holds share (or null, when this page can't be shared), rename,
  // and remove, with removeLabel saying whether removing deletes or leaves.
  function openPageMenu(row, title, actions) {
    menuActions = actions;
    heldRow = row;
    row.classList.add('is-held');
    const menu = byId('page-menu');
    menu.setAttribute('aria-label', title);
    fillExtraItems(actions.extra || []);
    byId('page-menu-share').hidden = !actions.share;
    const isLeave = actions.removeLabel === LEAVE_LABEL;
    byId('page-menu-remove').innerHTML = (isLeave ? LEAVE_ICON : TRASH_ICON) + actions.removeLabel;
    overlay.hidden = false;
    placeMenu(menu, row);
    // The menu takes its place before it grows, so it doesn't fly in.
    void menu.offsetHeight;
    overlay.classList.add('open');
  }

  function runMenuAction(name) {
    const action = menuActions && menuActions[name];
    closePageMenu();
    if (action) action();
  }

  function runExtraAction(index) {
    const extra = menuActions && menuActions.extra && menuActions.extra[index];
    closePageMenu();
    if (extra) extra.run();
  }

  for (const button of overlay.querySelectorAll('[data-action]')) {
    button.addEventListener('click', () => runMenuAction(button.dataset.action));
  }
  const extraSlot = byId('page-menu-extra');
  if (extraSlot) {
    extraSlot.addEventListener('click', event => {
      const item = event.target.closest('[data-extra]');
      if (item) runExtraAction(Number(item.dataset.extra));
    });
  }
  overlay.addEventListener('click', event => {
    if (event.target === overlay) closePageMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && overlay.classList.contains('open')) closePageMenu();
  });

  window.PageMenu = Object.freeze({ watchForHold, open: openPageMenu });
})();
