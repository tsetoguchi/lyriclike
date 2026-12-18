// One friendly question from Tao, asked once per person, ever (question_due
// from /api/me: 'drafts' or 'replace', picked by the server). A small card with
// a text box, Send, and an X. Send emails the answer through /api/feedback;
// /api/question only marks it asked. It opens after a save worked this visit,
// once the writer has left the lyrics, so it never lands on their words. A
// close that couldn't reach the server is kept on this device and sent again,
// so the card never comes back.
(function askOneQuestion(root) {
  'use strict';

  const QUESTIONS = Object.freeze({
    drafts: 'When you rework a song, do you ever wish you could go back to an earlier draft?',
    replace: 'If LyricLike went away tomorrow, what would you use instead?',
  });
  const STATUS = Object.freeze({ CLOSED: 'closed', ANSWERED: 'answered' });
  // A status the server hasn't heard yet. Kept across visits.
  const PENDING_KEY = 'question_status_pending';
  // A beat after the page settles, so the card never lands mid-tap.
  const SETTLE_MS = 1500;
  const FOCUS_DELAY_MS = 50;
  // coach-tour.js's open state.
  const TOUR_OPEN_CLASS = 'is-open';
  const OPEN_CLASS = 'open';
  // The overlay's fade out in styles.css, waited out before it is hidden.
  const CLOSE_FADE_TOKEN = '--duration-base';
  const SEND_LABEL = 'Send';
  const SENDING_LABEL = 'Sending…';
  const FAILED_MESSAGE = "Couldn't send it. Try again in a moment.";
  const HTTP_TOO_MANY_REQUESTS = 429;
  const TOO_MANY_MESSAGE = "You've sent a few already. Try again in a bit.";

  const { document } = root;
  let asked = false;
  let savedThisVisit = false;
  let isSending = false;
  let timer = null;
  // Typed since the cursor last went into the lyrics (welcome-question.js).
  let isWriting = false;

  const byId = id => document.getElementById(id);

  function readPending() {
    try {
      return root.localStorage.getItem(PENDING_KEY);
    } catch {
      return null;
    }
  }

  function writePending(status) {
    try {
      if (status) root.localStorage.setItem(PENDING_KEY, status);
      else root.localStorage.removeItem(PENDING_KEY);
    } catch {
      // Nowhere to keep it: this visit still won't ask again.
    }
  }

  // Kept on the device until the server has it, then forgotten.
  async function sendStatus(status) {
    writePending(status);
    try {
      const response = await root.fetch('/api/question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (response.ok) writePending(null);
    } catch {
      // Offline: sent again on the next sign-in check.
    }
  }

  function questionFor(user) {
    return user && Object.hasOwn(QUESTIONS, user.question_due) ? user.question_due : null;
  }

  function isDue() {
    return !asked && savedThisVisit && !readPending()
      && Boolean(questionFor(root.currentUser)) && Boolean(byId('question-overlay'));
  }

  function isBusy() {
    if (document.querySelector('.modal-overlay:not([hidden])')) return true;
    const tour = byId('coach-tour');
    if (tour && tour.classList.contains(TOUR_OPEN_CLASS)) return true;
    const editor = byId('lyrics');
    return isWriting && Boolean(editor) && document.activeElement === editor;
  }

  function isEditor(event) {
    return Boolean(event && event.target) && event.target === byId('lyrics');
  }

  function updateSendButton() {
    byId('question-send').disabled = isSending || !byId('question-input').value.trim();
  }

  function open() {
    asked = true;
    const question = questionFor(root.currentUser);
    byId('question-text').textContent = QUESTIONS[question];
    byId('question-form').hidden = false;
    byId('question-sent').hidden = true;
    byId('question-error').textContent = '';
    updateSendButton();
    const overlay = byId('question-overlay');
    overlay.hidden = false;
    overlay.classList.add(OPEN_CLASS);
    root.setTimeout(() => byId('question-input').focus(), FOCUS_DELAY_MS);
  }

  function hide() {
    const overlay = byId('question-overlay');
    overlay.classList.remove(OPEN_CLASS);
    const fadeMs = root.readMotionMs ? root.readMotionMs(CLOSE_FADE_TOKEN) : 0;
    root.setTimeout(() => { if (!overlay.classList.contains(OPEN_CLASS)) overlay.hidden = true; }, fadeMs);
  }

  // The X, Escape or a tap outside. After Send the answer is already marked.
  function close() {
    if (!byId('question-overlay').classList.contains(OPEN_CLASS)) return;
    if (root.currentUser) root.currentUser.question_due = null;
    if (byId('question-sent').hidden) sendStatus(STATUS.CLOSED);
    hide();
  }

  async function errorMessageFor(response) {
    if (response.status === HTTP_TOO_MANY_REQUESTS) return TOO_MANY_MESSAGE;
    try {
      return (await response.json()).message || FAILED_MESSAGE;
    } catch {
      return FAILED_MESSAGE;
    }
  }

  // The question rides along, so the email says what was asked.
  async function emailAnswer(question, answer) {
    try {
      const response = await root.fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `[Question: ${question}] ${QUESTIONS[question]}\n\n${answer}` }),
      });
      return response.ok ? null : await errorMessageFor(response);
    } catch {
      return FAILED_MESSAGE;
    }
  }

  function setSending(isNowSending) {
    isSending = isNowSending;
    byId('question-send').textContent = isNowSending ? SENDING_LABEL : SEND_LABEL;
    updateSendButton();
  }

  // Marked answered only once the email went: a failed send leaves the card
  // as it was, so the writer can try again.
  async function send(event) {
    event.preventDefault();
    const question = questionFor(root.currentUser);
    if (byId('question-send').disabled || !question) return;
    byId('question-error').textContent = '';
    setSending(true);
    const error = await emailAnswer(question, byId('question-input').value.trim());
    setSending(false);
    if (error) {
      byId('question-error').textContent = error;
      return;
    }
    root.currentUser.question_due = null;
    sendStatus(STATUS.ANSWERED);
    byId('question-input').value = '';
    byId('question-form').hidden = true;
    byId('question-sent').hidden = false;
    byId('question-close').focus();
  }

  // Busy now: the next blur, return to the page or save tries again.
  function tryNow() {
    timer = null;
    if (!isDue() || document.visibilityState === 'hidden' || isBusy()) return;
    open();
  }

  function tryLater() {
    if (!isDue()) return;
    if (timer !== null) root.clearTimeout(timer);
    timer = root.setTimeout(tryNow, SETTLE_MS);
  }

  // A close the server never heard goes again once someone is signed in. The
  // account still reads as due until it lands, so this visit asks nothing.
  function onAuthChecked() {
    const pending = readPending();
    if (pending) asked = true;
    if (pending && root.currentUser) sendStatus(pending);
    tryLater();
  }

  function closeOnScrimOrEscape(event) {
    const isScrimClick = event.type === 'click' && event.target === byId('question-overlay');
    const isEscape = event.type === 'keydown' && event.key === 'Escape';
    if (!isScrimClick && !isEscape) return;
    event.preventDefault();
    close();
  }

  const overlay = byId('question-overlay');
  if (overlay) {
    byId('question-close').addEventListener('click', close);
    byId('question-input').addEventListener('input', updateSendButton);
    byId('question-form').addEventListener('submit', send);
    overlay.addEventListener('click', closeOnScrimOrEscape);
    overlay.addEventListener('keydown', closeOnScrimOrEscape);
  }
  document.addEventListener('save-worked', () => { savedThisVisit = true; tryLater(); });
  document.addEventListener('auth-checked', onAuthChecked);
  document.addEventListener('input', event => { if (isEditor(event)) isWriting = true; });
  document.addEventListener('focusin', event => { if (isEditor(event)) isWriting = false; });
  document.addEventListener('focusout', tryLater);
  document.addEventListener('visibilitychange', tryLater);
  // The sign-in check may have finished before this script ran.
  if (root.currentUser) onAuthChecked();
})(typeof window !== 'undefined' ? window : globalThis);
