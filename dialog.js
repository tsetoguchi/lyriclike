// One panel for everything the app needs to ask. It comes in three shapes:
// a question with a field (naming a page), a question without one (deleting
// a page), and a question whose field has to be typed correctly before the
// answer counts (deleting an account with only Google). A field can also be a
// password (deleting an account that has one). A question can instead offer
// a short list of answers, each one tap ("What brings you to LyricLike?").
// open resolves with the field's contents, or true when there is no field,
// or the tapped answer's value, or null if the person backed out.
//
// window.openDialog stays as well: the closed extension script calls it by
// that name.
(function exposeDialog() {
  'use strict';

  const FOCUS_DELAY_MS = 50;
  // The overlay's fade out in styles.css, waited out before it is hidden.
  const CLOSE_FADE_TOKEN = '--duration-base';
  const OPEN_CLASS = 'open';
  // The touch screens styles.css asks about. On iPhone a tap inside
  // highlighted text only shows or hides the copy menu, so a name that
  // opened all highlighted could only be cleared, never edited.
  const TOUCH_MEDIA = '(hover: none) and (pointer: coarse)';

  const overlay = document.getElementById('dialog-overlay');
  const input = document.getElementById('dialog-input');
  const confirm = document.getElementById('dialog-confirm');
  const cancel = document.getElementById('dialog-cancel');
  const messageEl = document.getElementById('dialog-message');
  const noticeEl = document.getElementById('dialog-notice');
  const fieldEl = document.getElementById('dialog-field');
  const closeButton = document.getElementById('dialog-close');
  const choicesEl = document.getElementById('dialog-choices');
  const panel = document.getElementById('dialog-panel');

  let resolveDialog = null;
  let requiredAnswer = null;

  function showField(field) {
    fieldEl.hidden = !field;
    requiredAnswer = field && field.mustMatch ? field.mustMatch : null;
    if (!field) return;
    document.getElementById('dialog-label').textContent = field.label;
    input.placeholder = field.label;
    input.value = field.value || '';
    // A password field also tells password managers what to fill.
    input.type = field.type || 'text';
    input.autocomplete = field.type === 'password' ? 'current-password' : 'off';
    // Phones capitalise the first letter, which an email address never needs.
    if (requiredAnswer !== null) input.setAttribute('autocapitalize', 'off');
    else input.removeAttribute('autocapitalize');
  }

  // One button per answer; a tap answers with its value. Returns whether the
  // list is showing. A cached page from before the list has no element.
  function showChoices(choices) {
    if (!choicesEl) return false;
    choicesEl.textContent = '';
    choicesEl.hidden = !choices;
    if (!choices) return false;
    for (const { label, value } of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'modal-choice';
      button.textContent = label;
      button.addEventListener('click', () => close(value));
      choicesEl.appendChild(button);
    }
    return true;
  }

  // A list of answers starts with none of them lit, and not Skip either, so
  // the ring points at nothing. Tab still reaches the answers.
  function focusPanel() {
    if (!panel) { cancel.focus(); return; }
    panel.tabIndex = -1;
    panel.focus();
  }

  // Case doesn't count: email addresses ignore it, and so does typing DELETE.
  function isAnswerMatching(text) {
    return text.trim().toLowerCase() === requiredAnswer.toLowerCase();
  }

  // A second line under the message, for text an extension script sets. It is
  // set as text only, since the page did not write it.
  function showNotice(notice) {
    // A cached page from before the notice has no element: show nothing.
    if (!noticeEl) return;
    noticeEl.textContent = notice || '';
    noticeEl.hidden = !notice;
  }

  function open({
    heading, message, confirmLabel, danger, field, noCancel = false, cancelLabel = 'Cancel',
    notice, choices,
  }) {
    document.getElementById('dialog-title').textContent = heading;
    // A dialog that only tells something has nothing to cancel, so the X
    // closes it instead.
    cancel.hidden = noCancel;
    closeButton.hidden = !noCancel;
    cancel.textContent = cancelLabel;
    confirm.textContent = confirmLabel;
    confirm.classList.toggle('danger-btn', Boolean(danger));

    messageEl.textContent = message || '';
    messageEl.hidden = !message;
    showNotice(notice);

    showField(field);
    // A list of answers is its own way to answer, so there is no OK.
    confirm.hidden = showChoices(choices);
    updateConfirmState();

    overlay.hidden = false;
    overlay.classList.add(OPEN_CLASS);

    // Focus once the panel is on its way in, so iOS raises the keyboard for it.
    setTimeout(() => {
      if (field) { input.focus(); placeCursor(); } else if (!confirm.hidden) { confirm.focus(); } else { focusPanel(); }
    }, FOCUS_DELAY_MS);

    return new Promise(resolve => { resolveDialog = resolve; });
  }

  // A mouse gets the whole field selected, ready to type over. A finger
  // gets the cursor at the end, free to tap it anywhere in the text.
  function placeCursor() {
    const isTouch = window.matchMedia && window.matchMedia(TOUCH_MEDIA).matches;
    if (!isTouch) { input.select(); return; }
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }

  // Only a field that has to match can hold the button shut.
  function updateConfirmState() {
    confirm.disabled = requiredAnswer !== null && !isAnswerMatching(input.value);
  }

  function close(answer) {
    overlay.classList.remove(OPEN_CLASS);
    // Wait out the fade before taking it out of the page entirely.
    setTimeout(() => {
      if (!overlay.classList.contains(OPEN_CLASS)) overlay.hidden = true;
    }, readMotionMs(CLOSE_FADE_TOKEN));
    const resolve = resolveDialog;
    resolveDialog = null;
    requiredAnswer = null;
    if (resolve) resolve(answer);
  }

  function submit() {
    if (confirm.disabled) return;
    close(fieldEl.hidden ? true : input.value);
  }

  confirm.addEventListener('click', submit);
  cancel.addEventListener('click', () => close(null));
  closeButton.addEventListener('click', () => close(null));
  overlay.addEventListener('click', e => {
    if (e.target === overlay) close(null);
  });
  input.addEventListener('input', updateConfirmState);
  overlay.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target === input) { e.preventDefault(); submit(); }
    if (e.key === 'Escape') { e.preventDefault(); close(null); }
  });

  window.Dialog = { open, close };
  window.openDialog = open;
})();
