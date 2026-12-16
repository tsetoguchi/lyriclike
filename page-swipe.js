// On a phone, a page with a back arrow in its top row goes back with a swipe
// right, as iOS's own Back swipe does: Change password, Send feedback and
// Delete account (account-subpage.js) go back to the account page under
// them. A drag right anywhere on the page, past the slop and sideways
// enough, slides it off with the finger, the account page waiting under it.
// Let go, it springs on spring.js's spring, the sidebar's, starting at the
// finger's speed: thrown, the way it was thrown; else to the nearer end.
// Off the right edge it goes back as its back arrow would. Grabbed while it
// still springs, it stops under the finger. While a page is up this is the
// only swipe right, so the sidebar and the tabs stay put.
(function definePageSwipe() {
  'use strict';

  const PAGE_SELECTOR = '.is-page.open';
  const BACK_SELECTOR = '.account-subpage-back';
  // A drag is a Back swipe only this many times more across than down, as
  // for every swipe (tokens.css).
  const SIDEWAYS_TOKEN = '--swipe-sideways';
  // A drag that starts in a field moves its caret or selection instead.
  const FIELD_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

  let drag = null;
  // The spring carrying a page after a release, while it still moves, and
  // the page it carries.
  let spring = null;
  let springPage = null;

  // The page a swipe right goes back from, on a phone. Null if none.
  function pageNow() {
    if (!isMobileView()) return null;
    const page = document.querySelector(PAGE_SELECTOR);
    return page && page.querySelector(BACK_SELECTOR) ? page : null;
  }

  // Whether a swipe right now is this file's. sidebar-swipe.js and
  // tab-swipe.js ask too.
  function isActive() {
    return pageNow() !== null || spring !== null;
  }

  // Pure: where a page let go at `from` (px from its home, 0) comes to rest,
  // `width` being gone. Short of the throw travel it was not thrown.
  function restingOffset({ from, velocity, travel, width }) {
    const counted = window.Spring.countedSpeed(velocity, travel);
    return window.Spring.restingEnd({ from, velocity: counted, ends: [0, width] });
  }

  function layersFor(page) {
    return [{ el: page, frameAt: offset => ({ transform: `translateX(${offset}px)` }) }];
  }

  // The page's own slide (styles.css) stays off while a finger or the
  // spring holds it, its slide in too, or a drag in its first moments would
  // wait for that to end and then jump to the finger.
  function hold(page, offset) {
    page.style.transition = 'none';
    page.style.animation = 'none';
    page.style.transform = `translateX(${offset}px)`;
  }

  // The slide in stays held off while the page is open: let back in, it
  // would play again and slide the page in a second time. account-subpage.js
  // lets it back in as the page next opens.
  function letGo(page) {
    page.style.removeProperty('transform');
    page.style.removeProperty('transition');
  }

  // Stops the spring where it is, held there by the inline style.
  function catchSpring() {
    if (!spring) return null;
    const offset = spring.stop();
    spring = null;
    return { page: springPage, offset };
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1) return;
    const caught = catchSpring();
    const page = caught ? caught.page : pageNow();
    if (!page || !page.contains(event.target)) {
      if (caught) springTo(caught.page, caught.offset, 0, 0);
      return;
    }
    const isInField = Boolean(event.target.closest && event.target.closest(FIELD_SELECTOR));
    const touch = event.touches[0];
    drag = {
      page,
      startX: touch.clientX,
      startY: touch.clientY,
      base: caught ? caught.offset : 0,
      isDragging: false,
      isInField,
      samples: [],
    };
    // Caught mid-spring, it is already moving: it follows at once.
    if (caught) beginDrag();
  }

  function beginDrag() {
    drag.isDragging = true;
    drag.width = drag.page.offsetWidth;
    // Still sliding in, it is picked up where it shows, not where it ends.
    if (drag.base === 0) drag.base = shownOffset(drag.page);
    hold(drag.page, drag.base);
  }

  function shownOffset(page) {
    const shown = getComputedStyle(page).transform;
    if (!shown || shown === 'none') return 0;
    return new DOMMatrixReadOnly(shown).m41;
  }

  // The first moves past the slop decide: rightward, sideways enough, is
  // this drag; a scroll, or a swipe left, is left alone.
  function isDragRight(dx, dy) {
    if (!window.Swipe.isPastSlop(dx, dy)) return null;
    return dx > Math.abs(dy) * readMotionNumber(SIDEWAYS_TOKEN);
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    const dx = touch.clientX - drag.startX;
    if (!drag.isDragging) {
      const isRight = !drag.isInField && isDragRight(dx, touch.clientY - drag.startY);
      if (isRight === null) return;
      if (!isRight) {
        drag = null;
        return;
      }
      beginDrag();
    }
    event.preventDefault();
    window.Swipe.addSample(drag.samples, touch, event.timeStamp);
    const wanted = drag.base + dx;
    // Pulled left past home it gives a little, as iOS's rubber band does.
    const offset = wanted < 0
      ? -window.Spring.rubberBand(-wanted, drag.width)
      : Math.min(drag.width, wanted);
    drag.offset = offset;
    hold(drag.page, offset);
  }

  // Gone, it goes back as its back arrow would, from where it already is,
  // so nothing slides twice; home, its own styles take over again.
  function rest(page, to) {
    if (to > 0 && page.classList.contains('open')) {
      const back = page.querySelector(BACK_SELECTOR);
      if (back) back.click();
      // The closed page's own spot is off the right edge, where it is now.
      requestAnimationFrame(() => letGo(page));
      return;
    }
    letGo(page);
  }

  function springTo(page, from, to, velocity) {
    springPage = page;
    spring = window.Spring.start({
      from, to, velocity,
      layers: layersFor(page),
      onRest: resting => {
        if (spring !== resting) return;
        spring = null;
        resting.release();
        rest(page, to);
      },
    });
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended || !ended.isDragging) return;
    const from = ended.offset === undefined ? ended.base : ended.offset;
    const velocity = window.Swipe.releaseSpeed(ended.samples, event);
    const travel = window.Swipe.travelAt(ended, event);
    const to = restingOffset({ from, velocity, travel, width: ended.width });
    springTo(ended.page, from, to, velocity);
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (!ended || !ended.isDragging) return;
    springTo(ended.page, ended.offset === undefined ? ended.base : ended.offset, 0, 0);
  }

  window.Swipe.listen({ start: onTouchStart, move: onTouchMove, end: onTouchEnd, cancel: onTouchCancel });

  window.PageSwipe = { isActive, restingOffset };
})();
