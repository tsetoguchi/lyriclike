// "What brings you to LyricLike?", asked once in a new account's first week
// (welcome_due from /api/me). One tap, or Skip. The answer is kept with the
// account (functions/api/welcome.js), so whether people come back can be read
// against why they came. It waits until nothing else is open and the person
// isn't writing, so it never lands on top of their words.
(function askWhatBringsYou(root) {
  'use strict';

  const HEADING = 'What brings you to LyricLike?';
  const CHOICES = Object.freeze([
    { label: "Finishing a song I'm working on", value: 'one_song' },
    { label: 'I write songs often', value: 'often' },
    { label: 'Just trying it out', value: 'trying' },
    { label: 'Looking up rhymes', value: 'rhymes' },
  ]);
  const SKIPPED = 'skipped';
  const SKIP_LABEL = 'Skip';
  // A beat after the page settles, so the question never lands mid-tap.
  const SETTLE_MS = 1500;
  // coach-tour.js's open state.
  const TOUR_OPEN_CLASS = 'is-open';

  const { document } = root;
  let asked = false;
  let timer = null;
  // Typed since the cursor last went into the lyrics. On a computer the page
  // puts the cursor there by itself, so the cursor alone means nothing.
  let isWriting = false;

  // A page from before the dialog took a list of answers can't ask it.
  function isDue() {
    const user = root.currentUser;
    return !asked && Boolean(user && user.welcome_due) && Boolean(document.getElementById('dialog-choices'));
  }

  function isBusy() {
    const dialog = document.getElementById('dialog-overlay');
    if (dialog && !dialog.hidden) return true;
    const tour = document.getElementById('coach-tour');
    if (tour && tour.classList.contains(TOUR_OPEN_CLASS)) return true;
    // Naming the song: the question would take the cursor mid-word.
    const title = document.getElementById('lyrics-panel-title');
    if (title && document.activeElement === title) return true;
    const editor = document.getElementById('lyrics');
    return isWriting && Boolean(editor) && document.activeElement === editor;
  }

  function isEditor(event) {
    return Boolean(event && event.target) && event.target === document.getElementById('lyrics');
  }

  function send(answer) {
    return root.fetch('/api/welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer }),
    }).catch(() => {});
  }

  async function ask() {
    asked = true;
    const answer = await root.Dialog.open({ heading: HEADING, choices: CHOICES, cancelLabel: SKIP_LABEL });
    if (root.currentUser) root.currentUser.welcome_due = false;
    send(answer || SKIPPED);
  }

  // Busy now: the next blur, return to the page or sign-in check tries again.
  function tryNow() {
    timer = null;
    if (!isDue() || document.visibilityState === 'hidden' || isBusy()) return;
    ask();
  }

  function tryLater() {
    if (!isDue()) return;
    if (timer !== null) root.clearTimeout(timer);
    timer = root.setTimeout(tryNow, SETTLE_MS);
  }

  document.addEventListener('auth-checked', tryLater);
  document.addEventListener('input', event => { if (isEditor(event)) isWriting = true; });
  document.addEventListener('focusin', event => { if (isEditor(event)) isWriting = false; });
  document.addEventListener('focusout', tryLater);
  document.addEventListener('visibilitychange', tryLater);
  tryLater();
})(typeof window !== 'undefined' ? window : globalThis);
