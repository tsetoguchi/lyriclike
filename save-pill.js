// "Not saved. Try again" on a phone, where the title row has no room for the
// save status. It is one glass button in the page's top corner: the corner
// pill fades out for it (styles.css), so nothing on the page moves. It stays
// while the writer types on, and goes once a save works or the status has
// something else to say. storage.js tells it every status. On a computer the
// status stands beside the title, and this is not drawn.
(function defineSavePill(root) {
  'use strict';

  const UP_CLASS = 'is-up';
  const PROBLEM_TEXT_CLASS = 'save-pill-problem';
  const FAILED_WORDS = 'Not saved.';
  const RETRY_WORDS = 'Try again';
  // The statuses, as storage.js writes them, that leave the pill up.
  const SAVING_STATUS = 'Saving...';
  const UNSAVED_STATUS = 'Unsaved';

  const { document } = root;
  const pill = document.getElementById('save-pill');
  const button = document.getElementById('save-pill-btn');

  // What a tap does now, or null while a try is already out.
  let retry = null;

  function words(text, className = '') {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  }

  // The glass keeps its width as its words change, so it doesn't snap
  // narrower and back.
  function sayStatus(status) {
    button.style.minWidth = `${button.offsetWidth}px`;
    button.replaceChildren(words(status));
  }

  function show(sendAgain) {
    retry = sendAgain;
    button.style.minWidth = '';
    button.replaceChildren(words(FAILED_WORDS, PROBLEM_TEXT_CLASS), words(RETRY_WORDS));
    pill.classList.add(UP_CLASS);
  }

  function isUp() {
    return pill.classList.contains(UP_CLASS);
  }

  function follow(status) {
    if (!isUp() || status === UNSAVED_STATUS) return;
    retry = null;
    if (status === SAVING_STATUS) sayStatus(status);
    else pill.classList.remove(UP_CLASS);
  }

  function tryAgain() {
    if (!retry) return;
    root.AppHaptics.tap();
    retry();
  }

  // The words keep the cursor, and with it the keyboard.
  button.addEventListener('pointerdown', event => event.preventDefault());
  button.addEventListener('click', tryAgain);

  root.SavePill = { show, follow };
})(this);
