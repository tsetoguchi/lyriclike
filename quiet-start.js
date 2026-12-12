// A first visit starts quiet (sidebar-boot.js sets the classes before the
// first paint). The rhymes and the bar under the lyrics (on a phone, the
// Lyrics / Rhymes tabs and the bottom bar) stay away while the words are
// coming, and come back together once the writer stops: at the first pause,
// or when they leave the page. The rail's shortcuts come back when the
// sidebar is opened. A signed-in writer, or one who opens the example, gets
// everything at once.
(function startQuiet() {
  'use strict';

  const body = document.body;
  if (!body.classList.contains('quiet-rail')) return;

  // Long enough to outlast the gap between words, short enough to feel like
  // the page noticed the writer stop.
  const PAUSE_MS = 1500;

  const lyrics = document.getElementById('lyrics');
  let pauseTimer = null;

  function hasWords() {
    return lyrics.value.trim() !== '';
  }

  function stopListening() {
    clearTimeout(pauseTimer);
    lyrics.removeEventListener('input', waitForPause);
    lyrics.removeEventListener('blur', finish);
  }

  function finish() {
    clearTimeout(pauseTimer);
    if (!hasWords()) return;
    body.classList.remove('quiet-start', 'quiet-bar');
    stopListening();
  }

  function waitForPause() {
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(finish, PAUSE_MS);
  }

  function endAll() {
    body.classList.remove('quiet-start', 'quiet-bar', 'quiet-rail');
    stopListening();
  }

  lyrics.addEventListener('input', waitForPause);
  lyrics.addEventListener('blur', finish);
  document.addEventListener('sidebar-change', () => {
    if (body.classList.contains('sidebar-open')) body.classList.remove('quiet-rail');
  });
  document.addEventListener('auth-checked', () => {
    if (window.currentUser) endAll();
  });
  // In the phone app the system may have cleared every first-visit mark
  // while the sign-in survived. The phone says so long before the server
  // does, while the launch logo is still up.
  const savedSession = window.NativeShell && window.NativeShell.hasSavedSession;
  if (savedSession) {
    savedSession.then((signedIn) => {
      if (signedIn) endAll();
    });
  }
  if (window.currentUser) endAll();
  // Words already on the page at load (the example) show everything now.
  else finish();
})();
