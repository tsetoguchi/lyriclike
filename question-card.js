// One friendly question from Tao, asked once per person, ever (question_due
// from /api/me: 'drafts' or 'replace', picked by the server). A small card with
// a text box, Send, and an X. Send emails the answer through /api/feedback;
// /api/question only counts it shown and marks it asked. It opens after a save
// worked this visit, once the writer has left the lyrics, so it never lands on
// their words. A close that couldn't reach the server is kept on this device
// and sent again, so the card never comes back.
(function askOneQuestion(root) {
  'use strict';

  const QUESTIONS = Object.freeze({
    drafts: 'When you rework a song, do you ever wish you could go back to an earlier draft?',
    replace: 'If LyricLike went away tomorrow, what would you use instead?',
  });
  const STATUS = Object.freeze({ SHOWN: 'shown', CLOSED: 'closed', ANSWERED: 'answered' });
  // A status the server hasn't heard yet, with whose it is and which question
  // was shown: { userId, status, question }. Kept across visits.
  const PENDING_KEY = 'question_status_pending';
  // A beat after the page settles, so the card never lands mid-tap.
  const SETTLE_MS = 1500;
  const FOCUS_DELAY_MS = 50;
  // coach-tour.js's open state.
  const TOUR_OPEN_CLASS = 'is-open';
  // Anything else on top of the words: a popup or account page, the account
  // menu, an extension's panel, and on a phone the rhymes.
  const BUSY_SELECTOR = [
    '.modal-overlay:not([hidden])', '#account-menu:not([hidden])', '#side-panel:not([hidden])',
    '.main.show-rhymes',
  ].join(', ');
  // The sidebar covers the words only while its scrim shows (styles.css hides
  // the scrim once the sidebar docks beside the page on a wide screen).
  const SIDEBAR_OPEN_CLASS = 'sidebar-open';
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
  // The question the card showed this visit.
  let shown = null;
  let savedThisVisit = false;
  let isSending = false;
  let timer = null;
  // Typed since the cursor last went into the lyrics (welcome-question.js).
  let isWriting = false;

  const byId = id => document.getElementById(id);

  function readPending() {
    try {
      const pending = JSON.parse(root.localStorage.getItem(PENDING_KEY));
      return pending && typeof pending === 'object' ? pending : null;
    } catch {
      return null;
    }
  }

  function writePending(pending) {
    try {
      if (pending) root.localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
      else root.localStorage.removeItem(PENDING_KEY);
    } catch {
      // Nowhere to keep it: this visit still won't ask again.
    }
  }

  function postStatus(status, question) {
    return root.fetch('/api/question', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, question }),
    });
  }

  // Only a count, so one that can't get through is dropped.
  function countShown(question) {
    postStatus(STATUS.SHOWN, question).catch(() => {});
  }

  // The question shown goes with it, so the record matches what was asked.
  // Kept on the device until the server has it, then forgotten.
  async function sendStatus(pending) {
    writePending(pending);
    try {
      const response = await postStatus(pending.status, pending.question);
      if (response.ok) writePending(null);
    } catch {
      // Offline: sent again on the next sign-in check.
    }
  }

  function markAsked(status, question) {
    sendStatus({ userId: root.currentUser && root.currentUser.id, status, question });
  }

  function questionFor(user) {
    return user && Object.hasOwn(QUESTIONS, user.question_due) ? user.question_due : null;
  }

  function isDue() {
    return !asked && savedThisVisit && !readPending()
      && Boolean(questionFor(root.currentUser)) && Boolean(byId('question-overlay'));
  }

  function isSidebarOverWords() {
    const scrim = byId('sidebar-scrim');
    return Boolean(document.body) && document.body.classList.contains(SIDEBAR_OPEN_CLASS)
      && Boolean(scrim) && root.getComputedStyle(scrim).display !== 'none';
  }

  function isBusy() {
    if (document.querySelector(BUSY_SELECTOR) || isSidebarOverWords()) return true;
    const tour = byId('coach-tour');
    if (tour && tour.classList.contains(TOUR_OPEN_CLASS)) return true;
    if (isTitle(document.activeElement)) return true;
    const editor = byId('lyrics');
    return isWriting && Boolean(editor) && document.activeElement === editor;
  }

  // Naming the song: the card would take the cursor mid-word.
  function isTitle(element) {
    return Boolean(element) && element === byId('lyrics-panel-title');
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
    shown = question;
    byId('question-text').textContent = QUESTIONS[question];
    byId('question-form').hidden = false;
    byId('question-sent').hidden = true;
    byId('question-error').textContent = '';
    updateSendButton();
    const overlay = byId('question-overlay');
    overlay.hidden = false;
    overlay.classList.add(OPEN_CLASS);
    countShown(question);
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
    if (byId('question-sent').hidden) markAsked(STATUS.CLOSED, shown);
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
    const question = shown;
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
    markAsked(STATUS.ANSWERED, question);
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

  // A wait already running is kept: focus can move many times a second (an
  // add-on, the rhymes box), and restarting on each would never let it end.
  function tryLater() {
    if (!isDue() || timer !== null) return;
    timer = root.setTimeout(tryNow, SETTLE_MS);
  }

  // A close the server never heard goes again once its writer is signed in.
  // The account still reads as due until it lands, so this visit asks
  // nothing. Someone else signed in on this device drops it: it isn't theirs.
  function onAuthChecked() {
    const pending = readPending();
    const user = root.currentUser;
    if (pending && user && pending.userId === user.id) {
      asked = true;
      sendStatus(pending);
    } else if (pending && user) {
      writePending(null);
    }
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
  // Only leaving the lyrics or the title counts, not focus moving elsewhere
  // on the page.
  document.addEventListener('focusout', event => { if (isEditor(event) || isTitle(event.target)) tryLater(); });
  document.addEventListener('visibilitychange', tryLater);
  // The sign-in check may have finished before this script ran.
  if (root.currentUser) onAuthChecked();
})(typeof window !== 'undefined' ? window : globalThis);
