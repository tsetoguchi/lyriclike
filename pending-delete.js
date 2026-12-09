// A deleted page waits a few seconds before the server hears of it, so the
// notice under the title can offer Undo. One page waits at a time: deleting
// another sends the first. A separate file so its test can load it without
// the page.
(function definePendingDelete(root) {
  'use strict';

  const UNDO_WINDOW_MS = 8000;

  // send(page) deletes it for good; restore(page) puts it back on screen.
  function create({ send, restore, setTimer = setTimeout, clearTimer = clearTimeout, windowMs = UNDO_WINDOW_MS }) {
    let waiting = null;

    function hold(page) {
      sendNow();
      const timer = setTimer(sendNow, windowMs);
      waiting = { page, timer };
    }

    // The page waiting, if any, goes to the server now.
    function sendNow() {
      if (!waiting) return null;
      const { page, timer } = waiting;
      waiting = null;
      clearTimer(timer);
      return send(page);
    }

    function undo() {
      if (!waiting) return false;
      const { page, timer } = waiting;
      waiting = null;
      clearTimer(timer);
      restore(page);
      return true;
    }

    return {
      hold,
      sendNow,
      undo,
      isWaiting: id => Boolean(waiting && waiting.page.id === id),
      waitingPage: () => (waiting ? waiting.page : null),
    };
  }

  const api = { create, UNDO_WINDOW_MS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PendingDelete = api;
})(this);
