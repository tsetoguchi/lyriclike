// The feedback box the envelope at the foot of the sidebar opens. A message
// goes to /api/feedback, which emails it on; a thank-you replaces the form
// once it has gone.
const FEEDBACK_URL = '/api/feedback';
const FOCUS_DELAY_MS = 50;
// The overlay's fade out in styles.css, waited out before it is hidden; as
// a page over the phone's account page it slides out instead.
const CLOSE_FADE_TOKEN = '--duration-base';
const PAGE_SLIDE_TOKEN = '--duration-slow';
const PAGE_CLASS = 'is-page';
const HTTP_TOO_MANY_REQUESTS = 429;
const SEND_LABEL = 'Send';
const SENDING_LABEL = 'Sending…';
const TOO_MANY_MESSAGE = "You've sent a few already. Try again in a bit.";
const FAILED_MESSAGE = "Couldn't send it. Try again in a moment.";
const SIGNED_IN_NOTE = 'Your email comes with it, so I can reply.';
const SIGNED_OUT_NOTE = "Add your email if you'd like a reply.";

const overlay = document.getElementById('feedback-overlay');
const form = document.getElementById('feedback-form');
const input = document.getElementById('feedback-input');
const sendButton = document.getElementById('feedback-send');
const errorBox = document.getElementById('feedback-error');
const sentView = document.getElementById('feedback-sent');
const menuRow = document.getElementById('account-feedback-btn');

let isSending = false;

function updateSendButton() {
  sendButton.disabled = isSending || !input.value.trim();
}

function showForm() {
  form.hidden = false;
  sentView.hidden = true;
  errorBox.textContent = '';
  document.getElementById('feedback-note').textContent =
    window.currentUser ? SIGNED_IN_NOTE : SIGNED_OUT_NOTE;
  updateSendButton();
}

function isFeedbackOpen() {
  return overlay.classList.contains('open');
}

// A draft that wasn't sent is kept for the next time the box opens. On a
// phone the box also opens from the account page, as a page over it
// (account-subpage.js).
function openFeedbackBox() {
  const asPage = Boolean(window.AccountSubpage) && window.AccountSubpage.shape(overlay);
  if (!asPage && window.closeAccountMenu) window.closeAccountMenu();
  showForm();
  overlay.hidden = false;
  overlay.classList.add('open');
  setTimeout(() => input.focus(), FOCUS_DELAY_MS);
}

export function closeFeedbackBox() {
  overlay.classList.remove('open');
  const token = overlay.classList.contains(PAGE_CLASS) ? PAGE_SLIDE_TOKEN : CLOSE_FADE_TOKEN;
  setTimeout(() => { if (!isFeedbackOpen()) overlay.hidden = true; }, readMotionMs(token));
}

// Leaving the page puts focus back on the account page's row.
function leaveFeedbackBox() {
  const wasPage = overlay.classList.contains(PAGE_CLASS);
  closeFeedbackBox();
  if (wasPage && menuRow) menuRow.focus({ preventScroll: true });
}

async function errorMessageFor(response) {
  if (response.status === HTTP_TOO_MANY_REQUESTS) return TOO_MANY_MESSAGE;
  try {
    return (await response.json()).message || FAILED_MESSAGE;
  } catch {
    return FAILED_MESSAGE;
  }
}

async function postMessage(message) {
  try {
    const response = await fetch(FEEDBACK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    return response.ok ? null : await errorMessageFor(response);
  } catch {
    return FAILED_MESSAGE;
  }
}

function setSending(isNowSending) {
  isSending = isNowSending;
  sendButton.textContent = isNowSending ? SENDING_LABEL : SEND_LABEL;
  updateSendButton();
}

async function sendFeedback(event) {
  event.preventDefault();
  if (sendButton.disabled) return;
  errorBox.textContent = '';
  setSending(true);
  const error = await postMessage(input.value.trim());
  setSending(false);
  if (error) {
    errorBox.textContent = error;
    return;
  }
  input.value = '';
  form.hidden = true;
  sentView.hidden = false;
  document.getElementById('feedback-done').focus();
}

function closeOnScrimOrEscape(event) {
  const isScrimClick = event.type === 'click' && event.target === overlay;
  const isEscape = event.type === 'keydown' && event.key === 'Escape';
  if (!isScrimClick && !isEscape) return;
  event.preventDefault();
  closeFeedbackBox();
}

// The envelope sits in the sidebar and on the folded sidebar's rail; on a
// phone, words at the sidebar's foot and a row in the account menu open it.
for (const button of document.querySelectorAll('[data-feedback-open]')) {
  button.addEventListener('click', openFeedbackBox);
}
document.getElementById('feedback-cancel').addEventListener('click', closeFeedbackBox);
document.getElementById('feedback-done').addEventListener('click', leaveFeedbackBox);
document.getElementById('feedback-page-back').addEventListener('click', leaveFeedbackBox);
input.addEventListener('input', updateSendButton);
form.addEventListener('submit', sendFeedback);
overlay.addEventListener('click', closeOnScrimOrEscape);
overlay.addEventListener('keydown', closeOnScrimOrEscape);
