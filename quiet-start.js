// A first visit starts quiet (sidebar-boot.js sets the classes before the
// first paint). Each part comes back once it has something to do: the rhymes
// (on a phone, the Lyrics / Rhymes tabs) with the first line, the bar under
// the lyrics (on a phone, the bottom bar) with the second, and the rail's shortcuts when the sidebar is opened. A
// signed-in writer, or one who opens the example, gets everything at once.
(function startQuiet() {
  'use strict';

  const body = document.body;
  if (!body.classList.contains('quiet-rail')) return;

  const lyrics = document.getElementById('lyrics');

  function writtenLineCount() {
    return lyrics.value.split('\n').filter(line => line.trim()).length;
  }

  function settle() {
    const lines = writtenLineCount();
    if (lines >= 1) body.classList.remove('quiet-start');
    if (lines >= 2) body.classList.remove('quiet-bar');
    if (!body.classList.contains('quiet-bar')) lyrics.removeEventListener('input', settle);
  }

  function endAll() {
    body.classList.remove('quiet-start', 'quiet-bar', 'quiet-rail');
    lyrics.removeEventListener('input', settle);
  }

  lyrics.addEventListener('input', settle);
  document.addEventListener('sidebar-change', () => {
    if (body.classList.contains('sidebar-open')) body.classList.remove('quiet-rail');
  });
  document.addEventListener('auth-checked', () => {
    if (window.currentUser) endAll();
  });
  if (window.currentUser) endAll();
  else settle();
})();
