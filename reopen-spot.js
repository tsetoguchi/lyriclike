// Coming back puts the writer where they left off. The page itself already
// comes back (storage.js keeps the open page as the draft); this keeps the
// rest: how far down the lyrics they were, and on a phone whether they were
// on the Rhymes tab and for which word. It is kept each time the page goes
// out of sight, which is the last chance an app closed from the app switcher
// gets, and put back once the notebook has opened. After a long time away it
// is a fresh start, the same gap hub-gate.js uses for the start screen.
(function defineReopenSpot(root) {
  'use strict';

  const SPOT_STORAGE_KEY = 'reopen_spot';
  const MAX_AGE_MS = 6 * 60 * 60 * 1000;
  const LYRICS_TAB = 'lyrics';
  const RHYMES_TAB = 'rhymes';
  const PHONE_QUERY = '(max-width: 768px)';
  const NOTEBOOK_OPENED_EVENT = 'notebook-opened';
  // Rhyme words are short; anything longer is not one of ours.
  const MAX_WORD_LENGTH = 64;

  // Pure: what to put back, or null for nothing. Only the page it was kept
  // for, and only if it is recent. A word they came in on a link for beats
  // the old one: only the scroll comes back then.
  function spotToRestore(saved, { pageId, nowMs, cameForWord = false }) {
    if (!saved || typeof saved !== 'object' || saved.pageId !== pageId) return null;
    if (!Number.isFinite(saved.at) || nowMs - saved.at >= MAX_AGE_MS || nowMs < saved.at) return null;
    const scrollTop = Number.isFinite(saved.scrollTop) && saved.scrollTop > 0 ? saved.scrollTop : 0;
    const word = !cameForWord && typeof saved.word === 'string' && saved.word.length <= MAX_WORD_LENGTH ? saved.word : '';
    // The Rhymes tab only comes back with a word to show on it.
    const tab = saved.tab === RHYMES_TAB && word ? RHYMES_TAB : LYRICS_TAB;
    return { scrollTop, tab, word };
  }

  function lyricsArea() {
    return document.querySelector('.lyrics-area');
  }

  // A hidden box reads as scrolled to the top, and the lyrics hide behind
  // the phone's Rhymes tab, so their spot is noted while they show.
  let lyricsScrollTop = 0;

  function noteLyricsScroll() {
    const area = lyricsArea();
    if (area && area.getClientRects().length > 0) lyricsScrollTop = Math.round(area.scrollTop);
  }

  function shownWord() {
    const el = document.getElementById('tab-rhyme-word');
    return el ? el.textContent.trim() : '';
  }

  function currentTab() {
    const mainEl = document.querySelector('.main');
    return mainEl && mainEl.classList.contains('show-rhymes') ? RHYMES_TAB : LYRICS_TAB;
  }

  function keepSpot() {
    // storage.js's open page; a page not yet in the notebook has nothing to
    // come back to.
    if (typeof currentLyricId !== 'string' || !window.NotebookList || !NotebookList.has(currentLyricId)) return;
    noteLyricsScroll();
    try {
      localStorage.setItem(SPOT_STORAGE_KEY, JSON.stringify({
        pageId: currentLyricId,
        scrollTop: lyricsScrollTop,
        tab: currentTab(),
        word: shownWord(),
        at: Date.now(),
      }));
    } catch {
      // Nothing to keep it in: the page still comes back, at the top.
    }
  }

  function readSpot() {
    try {
      return JSON.parse(localStorage.getItem(SPOT_STORAGE_KEY));
    } catch {
      return null;
    }
  }

  function putBackSpot() {
    if (typeof currentLyricId !== 'string') return;
    const spot = spotToRestore(readSpot(), {
      pageId: currentLyricId,
      nowMs: Date.now(),
      cameForWord: window.cameForLinkedWord === true,
    });
    if (!spot) return;
    if (spot.word && window.showRhymesForWord) window.showRhymesForWord(spot.word, null);
    // Before the tab switch: a hidden box can't be scrolled, but it keeps
    // the spot it had when it hid.
    const area = lyricsArea();
    if (area && spot.scrollTop) {
      area.scrollTop = spot.scrollTop;
      lyricsScrollTop = Math.round(area.scrollTop);
    }
    const isPhone = window.matchMedia(PHONE_QUERY).matches;
    if (isPhone && spot.tab === RHYMES_TAB && typeof switchMobileTab === 'function') {
      switchMobileTab(RHYMES_TAB);
    }
  }

  const ReopenSpot = { spotToRestore, MAX_AGE_MS };

  if (typeof module === 'object' && module.exports) {
    module.exports = ReopenSpot;
    return;
  }
  const area = lyricsArea();
  if (area) area.addEventListener('scroll', noteLyricsScroll, { passive: true });
  root.addEventListener('pagehide', keepSpot);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') keepSpot();
  });
  document.addEventListener(NOTEBOOK_OPENED_EVENT, putBackSpot, { once: true });
})(typeof window !== 'undefined' ? window : globalThis);
