// On a phone, the account page and the pages over it (page-swipe.js) give
// a little under a finger pulled past their top or bottom, as an iOS list
// does, even when nothing more is there: the rows stretch after the finger
// on spring.js's rubber band, and let go they spring home on its spring,
// starting at the finger's speed. The top row (the title and its X, or the
// back arrow) holds still, as iOS's bar does. A drag that has rows left to
// scroll scrolls them; a drag sideways is page-swipe.js's.
(function definePageBounce() {
  'use strict';

  const ACCOUNT_PAGE_ID = 'account-menu';
  const PAGE_SELECTOR = '.is-page.open';
  // The rows that hold still: each page's top row.
  const STILL_SELECTOR = '.account-page-top, .account-subpage-top';
  // A drag is a pull only this many times more down than across, the same
  // share every swipe takes the other way (tokens.css).
  const SIDEWAYS_TOKEN = '--swipe-sideways';

  let drag = null;
  // The spring carrying the rows home, while they still move, and them.
  let spring = null;
  let springRows = null;

  // The page a pull moves now, on a phone: the topmost one up. Its scroller
  // is what scrolls; its rows are what move, all but its top row.
  function pageNow() {
    if (!isMobileView()) return null;
    const page = document.querySelector(PAGE_SELECTOR);
    if (page) return { scroller: page, rows: rowsOf(page.querySelector('.modal-panel') || page) };
    const accountPage = document.getElementById(ACCOUNT_PAGE_ID);
    if (!accountPage || accountPage.hidden) return null;
    return { scroller: accountPage, rows: rowsOf(accountPage) };
  }

  function rowsOf(holder) {
    return [...holder.children].filter(row => !row.matches(STILL_SELECTOR) && !row.hidden);
  }

  // Pure: whether a pull that way (dy > 0 down) has no rows left to scroll.
  function isAtEnd({ dy, scrollTop, scrollHeight, clientHeight }) {
    if (dy > 0) return scrollTop <= 0;
    return scrollTop + clientHeight >= scrollHeight - 1;
  }

  // Pure: how far the rows show for a pull of `pulled` px, either way. As
  // UIScrollView's band, it gives less and less toward the page's height.
  function stretched(pulled, height) {
    const shown = window.Spring.rubberBand(Math.abs(pulled), height);
    return pulled < 0 ? -shown : shown;
  }

  function layersFor(rows) {
    return rows.map(el => ({ el, frameAt: offset => ({ transform: `translateY(${offset}px)` }) }));
  }

  function place(rows, offset) {
    for (const row of rows) row.style.transform = `translateY(${offset}px)`;
  }

  function letGo(rows) {
    for (const row of rows) row.style.removeProperty('transform');
  }

  // Stops the spring where it is; returns that offset, or null.
  function catchSpring() {
    if (!spring) return null;
    const offset = spring.stop();
    spring = null;
    return offset;
  }

  function onTouchStart(event) {
    drag = null;
    if (event.touches.length !== 1) return;
    const page = pageNow();
    const caught = catchSpring();
    if (!page || !page.scroller.contains(event.target)) {
      if (caught !== null) springHome(springRows, caught, 0);
      return;
    }
    const touch = event.touches[0];
    drag = {
      ...page,
      startX: touch.clientX,
      startY: touch.clientY,
      // Caught mid-spring, the pull goes on from where the rows are, as the
      // finger had pulled that far already.
      base: caught === null ? 0 : caught,
      isCaught: caught !== null,
      isPulling: false,
      samples: [],
    };
    // Caught mid-spring, the rows wait where they are for the first move.
    if (drag.isCaught) place(drag.rows, caught);
  }

  function beginPull() {
    drag.isPulling = true;
    drag.height = drag.scroller.clientHeight;
    // The pull the rows' place stands for, so the stretch picks up there.
    drag.pulledBase = unstretch(drag.base, drag.height);
  }

  // Pure: the pull that shows the rows `offset` px away.
  function unstretch(offset, height) {
    if (offset === 0) return 0;
    const band = readMotionNumber('--spring-rubber-band');
    const share = Math.min(Math.abs(offset) / height, 0.99);
    const pulled = (height / band) * (1 / (1 - share) - 1);
    return offset < 0 ? -pulled : pulled;
  }

  // The first moves past the slop decide: up or down, more than across,
  // with no rows left to scroll that way, is a pull.
  function isPull(dx, dy) {
    if (!window.Swipe.isPastSlop(dx, dy)) return null;
    if (Math.abs(dy) <= Math.abs(dx) * readMotionNumber(SIDEWAYS_TOKEN)) return false;
    // Caught stretched, any pull up or down takes them on from there.
    if (drag.isCaught) return true;
    const { scrollTop, scrollHeight, clientHeight } = drag.scroller;
    return isAtEnd({ dy, scrollTop, scrollHeight, clientHeight });
  }

  function onTouchMove(event) {
    if (!drag) return;
    const touch = event.touches[0];
    const dy = touch.clientY - drag.startY;
    if (!drag.isPulling) {
      const pull = isPull(touch.clientX - drag.startX, dy);
      if (pull === null) return;
      if (!pull) {
        // A sideways drag on rows caught stretched lets them spring home.
        if (drag.isCaught) springHome(drag.rows, drag.base, 0);
        drag = null;
        return;
      }
      beginPull();
    }
    event.preventDefault();
    window.Swipe.addSample(drag.samples, touch, event.timeStamp, 'y');
    drag.offset = stretched(drag.pulledBase + dy, drag.height);
    place(drag.rows, drag.offset);
  }

  function springHome(rows, from, velocity) {
    springRows = rows;
    spring = window.Spring.start({
      from, to: 0, velocity,
      layers: layersFor(rows),
      onRest: resting => {
        if (spring !== resting) return;
        spring = null;
        resting.release();
        letGo(rows);
      },
    });
  }

  function onTouchEnd(event) {
    const ended = drag;
    drag = null;
    if (!ended || !ended.isPulling) return;
    const from = ended.offset === undefined ? ended.base : ended.offset;
    // The rows move slower than the finger, by the band's give there, so
    // the spring starts at the rows' own speed.
    const pulled = unstretch(from, ended.height);
    const give = pulled === 0 ? 1 : from / pulled;
    springHome(ended.rows, from, window.Swipe.releaseSpeed(ended.samples, event, 'y') * give);
  }

  function onTouchCancel() {
    const ended = drag;
    drag = null;
    if (!ended || !ended.isPulling) return;
    springHome(ended.rows, ended.offset === undefined ? ended.base : ended.offset, 0);
  }

  window.Swipe.listen({ start: onTouchStart, move: onTouchMove, end: onTouchEnd, cancel: onTouchCancel });

  window.PageBounce = { isAtEnd, stretched };
})();
