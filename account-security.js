// The account menu's password and delete items: changing the password in its
// own box, emailing a Google-only account a link to set one, and deleting
// the account. On a phone's account page the box and the delete question are
// pages of their own (account-subpage.js). A deletion waits 14 days; signing in before then keeps the
// account, and the page says so once.

(function initAccountSecurity() {
  const MIN_PASSWORD_LENGTH = 8;
  const MAX_PASSWORD_LENGTH = 256;
  const HTTP_UNAUTHORIZED = 401;
  const HTTP_FORBIDDEN = 403;
  const HTTP_TOO_MANY_REQUESTS = 429;
  const NETWORK_FAILURE = 0;
  // A sign-in that kept the account says so only if the page hears of it soon
  // after, and only once per sign-in.
  const KEPT_NOTICE_WINDOW_MS = 60 * 60 * 1000;
  const KEPT_NOTICE_KEY = 'lyriclike.deletionKeptNoticeShown';

  const TEXT = Object.freeze({
    ENTER_CURRENT: 'Enter your current password.',
    DELETE_WORD: 'DELETE',
    TOO_SHORT: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    TOO_LONG: `Use at most ${MAX_PASSWORD_LENGTH} characters.`,
    CHANGED_HEADING: 'Password changed',
    CHANGED: 'Any other devices were signed out.',
    LINK_SENT_FALLBACK: 'We sent you a link.',
    JUNK: 'Not there? Check your junk folder.',
    OFFLINE: "Couldn't reach the server. Check your connection and try again.",
    FAILED: 'Something went wrong. Try again.',
    DELETE_WARNING:
      'This deletes your account and every page saved to it in 14 days. '
      + 'Sign in before then to keep it.',
    DELETE_WITH_PASSWORD: 'Enter your password to confirm.',
    KEPT: "Welcome back. Your account won't be deleted.",
    WRONG_PASSWORD: "That password isn't right.",
    TOO_MANY: 'Too many tries. Wait a few minutes, then try again.',
  });

  const overlay = document.getElementById('password-overlay');
  const accountButton = document.getElementById('account-settings-btn');
  const changeButton = document.getElementById('change-password-btn');
  const addButton = document.getElementById('add-password-btn');
  const form = document.getElementById('change-password-form');
  const usernameInput = document.getElementById('security-username');
  const currentInput = document.getElementById('current-password');
  const newInput = document.getElementById('new-password');
  const newHint = document.getElementById('new-password-hint');
  const errorEl = document.getElementById('security-error');
  const cancelButton = document.getElementById('cancel-password-btn');
  const saveButton = document.getElementById('save-password-btn');
  const statusEl = document.getElementById('security-status');

  const deleteOverlay = document.getElementById('delete-overlay');
  const deleteForm = document.getElementById('delete-form');
  const deleteInput = document.getElementById('delete-input');
  const deleteError = document.getElementById('delete-error');
  const deleteConfirm = document.getElementById('delete-confirm');
  const deleteButton = document.getElementById('settings-delete-account-btn');
  // The page slides out over this long before it is taken out of the page.
  const PAGE_SLIDE_TOKEN = '--duration-slow';

  let busy = false;
  let deleteNotice = null;
  // Whether the password box is open as a page over the account page.
  let passwordAsPage = false;
  // What the delete page's field has to say, or null for a password.
  let deleteMustMatch = null;

  // ── Server ──

  // Resolves with { status, data }. A network failure is status 0, never a throw.
  async function sendJson(url, method, payload) {
    try {
      const init = { method };
      if (payload !== undefined) {
        init.headers = { 'Content-Type': 'application/json' };
        init.body = JSON.stringify(payload);
      }
      const res = await fetch(url, init);
      const data = await res.json().catch(() => null);
      return { status: res.status, data };
    } catch {
      return { status: NETWORK_FAILURE, data: null };
    }
  }

  function isOk(result) {
    return result.status >= 200 && result.status < 300;
  }

  function errorCode(result) {
    const error = result.data && result.data.error;
    return error && typeof error.code === 'string' ? error.code : null;
  }

  // The server's messages are written for people, so they are shown as they are.
  function failureMessage(result) {
    if (result.status === NETWORK_FAILURE) return TEXT.OFFLINE;
    const error = result.data && result.data.error;
    return error && typeof error.message === 'string' ? error.message : TEXT.FAILED;
  }

  function closeMenu() {
    if (window.closeAccountMenu) window.closeAccountMenu();
  }

  // The session ran out while the menu or the password box was open.
  function endExpiredSession() {
    closeMenu();
    closePasswordBox();
    closeDeletePage();
    if (window.handleSessionExpired) window.handleSessionExpired();
  }

  // ── Showing the menu items ──

  function showStatus(text) {
    statusEl.textContent = text || '';
    statusEl.hidden = !text;
  }

  function clearError() {
    errorEl.textContent = '';
    newHint.classList.remove('is-error');
    [currentInput, newInput].forEach(input => {
      input.classList.remove('has-error');
      input.removeAttribute('aria-invalid');
    });
  }

  function showError(text, field) {
    clearError();
    const line = document.createElement('p');
    line.textContent = text;
    errorEl.appendChild(line);
    if (field) {
      field.classList.add('has-error');
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
    if (field === newInput && text === TEXT.TOO_SHORT) newHint.classList.add('is-error');
  }

  // The menu has no room for two password fields, so the form opens in a box
  // of its own and the menu steps aside. From the phone's account page it is
  // a page over it, and the account page stays.
  function openPasswordBox() {
    passwordAsPage = Boolean(window.AccountSubpage) && window.AccountSubpage.shape(overlay);
    if (!passwordAsPage) closeMenu();
    form.reset();
    clearError();
    overlay.classList.add('open');
    currentInput.focus();
  }

  function closePasswordBox() {
    overlay.classList.remove('open');
    form.reset();
    clearError();
  }

  function cancelPasswordBox() {
    closePasswordBox();
    (passwordAsPage ? changeButton : accountButton).focus();
  }

  // The password items only show when passwords are switched on. An account
  // with a password can change it; one with only Google can add one.
  async function showAccountSecurity(user) {
    if (!user) return;
    usernameInput.value = user.email || '';
    showStatus('');
    changeButton.hidden = true;
    addButton.hidden = true;

    const methods = window.loadAuthMethods ? await window.loadAuthMethods() : { password: false };
    if (!methods.password || window.currentUser !== user) return;
    changeButton.hidden = !user.has_password;
    addButton.hidden = user.has_password;
  }

  // ── Changing the password ──

  function checkNewPassword(password) {
    const length = [...password.normalize('NFKC')].length;
    if (length < MIN_PASSWORD_LENGTH) return TEXT.TOO_SHORT;
    if (length > MAX_PASSWORD_LENGTH) return TEXT.TOO_LONG;
    return null;
  }

  // Which field a server error code is about.
  function fieldForCode(code) {
    if (code === 'wrong_password') return currentInput;
    if (code && code.startsWith('password_')) return newInput;
    return null;
  }

  async function submitChange(event) {
    event.preventDefault();
    if (busy) return;
    showStatus('');

    if (!currentInput.value) { showError(TEXT.ENTER_CURRENT, currentInput); return; }
    const problem = checkNewPassword(newInput.value);
    if (problem) { showError(problem, newInput); return; }

    busy = true;
    saveButton.disabled = true;
    const result = await sendJson('/api/me/password', 'POST', {
      current_password: currentInput.value,
      password: newInput.value,
    });
    busy = false;
    saveButton.disabled = false;

    if (result.status === HTTP_UNAUTHORIZED) { endExpiredSession(); return; }
    if (!isOk(result)) {
      showError(failureMessage(result), fieldForCode(errorCode(result)));
      return;
    }
    if (result.data && result.data.user) window.currentUser = result.data.user;
    closePasswordBox();
    // Back on the account page, the news shows under the row, not in a popup.
    if (passwordAsPage) {
      showStatus(`${TEXT.CHANGED_HEADING}. ${TEXT.CHANGED}`);
      changeButton.focus();
      return;
    }
    await Dialog.open({
      heading: TEXT.CHANGED_HEADING, message: TEXT.CHANGED, confirmLabel: 'OK', noCancel: true,
    });
    accountButton.focus();
  }

  // ── Adding a password ──

  async function sendPasswordLink() {
    if (busy) return;
    busy = true;
    addButton.disabled = true;
    const result = await sendJson('/api/me/password-link', 'POST');
    busy = false;
    addButton.disabled = false;

    if (result.status === HTTP_UNAUTHORIZED) { endExpiredSession(); return; }
    if (!isOk(result)) { showStatus(failureMessage(result)); return; }
    const sent = result.data && typeof result.data.message === 'string'
      ? result.data.message : TEXT.LINK_SENT_FALLBACK;
    showStatus(`${sent} ${TEXT.JUNK}`);
  }

  // ── Deleting the account ──

  // An account with a password gives it again. One without has none to ask
  // for, so the address has to be typed back instead. Sign in with Apple can
  // hide the address behind a relay one the person never saw, so there a word
  // is typed instead.
  function hasAppleSignIn(user) {
    return Array.isArray(user.providers) && user.providers.includes('apple');
  }

  // Set through the extension hook (extensions.js), which checks the text.
  function setDeleteNotice(text) {
    deleteNotice = text;
  }

  function askToDelete(user, note) {
    const ask = deleteAsk(user);
    const field = ask.mustMatch === null
      ? { label: ask.label, value: '', type: 'password' }
      : { label: ask.label, value: '', mustMatch: ask.mustMatch };
    return Dialog.open({
      heading: 'Delete account',
      message: [note, ask.message].filter(Boolean).join(' '),
      notice: deleteNotice,
      confirmLabel: 'Delete account',
      danger: true,
      field,
    });
  }

  // "December 28, 2026", in UTC, as the email says it.
  function dateText(time) {
    return new Date(time).toLocaleDateString('en-US', {
      timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric',
    });
  }

  function tellDeletionDate(data) {
    if (!data || typeof data.delete_after !== 'number' || !window.PageNotice) return;
    window.PageNotice.show(
      `Your account will be deleted on ${dateText(data.delete_after)}. Sign in before then to keep it.`);
  }

  function readShownKeptNotice() {
    try {
      return localStorage.getItem(KEPT_NOTICE_KEY);
    } catch {
      return null;
    }
  }

  function rememberShownKeptNotice(time) {
    try {
      localStorage.setItem(KEPT_NOTICE_KEY, String(time));
    } catch {
      // Private browsing: the notice may show again on this sign-in's next load.
    }
  }

  // The sign-in that kept the account set deletion_cancelled_at (/api/me).
  function isKeptNoticeDue(user) {
    const keptAt = user && user.deletion_cancelled_at;
    if (typeof keptAt !== 'number') return false;
    if (Date.now() - keptAt > KEPT_NOTICE_WINDOW_MS) return false;
    return readShownKeptNotice() !== String(keptAt);
  }

  function showKeptNotice() {
    const user = window.currentUser;
    if (!isKeptNoticeDue(user) || !window.PageNotice) return;
    rememberShownKeptNotice(user.deletion_cancelled_at);
    window.PageNotice.show(TEXT.KEPT);
  }

  // What the delete question asks for: the password, or a word typed back.
  function deleteAsk(user) {
    if (user.has_password) {
      return { label: 'Password', type: 'password', mustMatch: null,
        message: `${TEXT.DELETE_WARNING} ${TEXT.DELETE_WITH_PASSWORD}` };
    }
    const word = hasAppleSignIn(user) ? TEXT.DELETE_WORD : user.email;
    return { label: hasAppleSignIn(user) ? 'Type DELETE' : 'Email address', type: 'text',
      mustMatch: word, message: `${TEXT.DELETE_WARNING} Type ${word} to confirm.` };
  }

  // ── Deleting from the phone's account page ──

  // Case doesn't count: email addresses ignore it, and so does typing DELETE.
  function updateDeleteConfirm() {
    deleteConfirm.disabled = busy || (deleteMustMatch !== null
      && deleteInput.value.trim().toLowerCase() !== deleteMustMatch.toLowerCase());
  }

  function openDeletePage(user) {
    const ask = deleteAsk(user);
    deleteMustMatch = ask.mustMatch;
    document.getElementById('delete-message').textContent = ask.message;
    const noticeEl = document.getElementById('delete-notice');
    noticeEl.textContent = deleteNotice || '';
    noticeEl.hidden = !deleteNotice;
    document.getElementById('delete-label').textContent = ask.label;
    deleteInput.type = ask.type;
    deleteInput.autocomplete = ask.type === 'password' ? 'current-password' : 'off';
    deleteInput.value = '';
    deleteInput.classList.remove('has-error');
    deleteInput.removeAttribute('aria-invalid');
    deleteError.textContent = '';
    updateDeleteConfirm();
    window.AccountSubpage.shape(deleteOverlay);
    deleteOverlay.hidden = false;
    deleteOverlay.classList.add('open');
    deleteInput.focus();
  }

  function closeDeletePage() {
    if (!deleteOverlay.classList.contains('open')) return;
    deleteOverlay.classList.remove('open');
    setTimeout(() => {
      if (!deleteOverlay.classList.contains('open')) deleteOverlay.hidden = true;
    }, readMotionMs(PAGE_SLIDE_TOKEN));
  }

  function showDeleteError(text) {
    deleteError.textContent = text;
    deleteInput.classList.add('has-error');
    deleteInput.setAttribute('aria-invalid', 'true');
    deleteInput.focus();
    deleteInput.select();
  }

  // A wrong password or a failure says so on the page, which stays open.
  async function submitDeletePage(event) {
    event.preventDefault();
    const user = window.currentUser;
    if (busy || deleteConfirm.disabled || !user) return;
    deleteError.textContent = '';
    busy = true;
    updateDeleteConfirm();
    const result = user.has_password
      ? await sendJson('/api/account', 'DELETE', { password: deleteInput.value })
      : await sendJson('/api/account', 'DELETE');
    busy = false;
    updateDeleteConfirm();

    if (isOk(result)) {
      closeDeletePage();
      closeMenu();
      endSession();
      tellDeletionDate(result.data);
      return;
    }
    if (result.status === HTTP_UNAUTHORIZED) { endExpiredSession(); return; }
    if (result.status === HTTP_FORBIDDEN && errorCode(result) === 'wrong_password') {
      showDeleteError(TEXT.WRONG_PASSWORD);
      return;
    }
    showDeleteError(result.status === HTTP_TOO_MANY_REQUESTS ? TEXT.TOO_MANY : failureMessage(result));
  }

  function backFromDeletePage() {
    closeDeletePage();
    deleteButton.focus();
  }

  // A wrong password asks again; any other failure says so and stops.
  // Nothing on screen changes until the server has deleted the account.
  async function deleteAccount() {
    const user = window.currentUser;
    if (!user || !user.email) return;
    if (window.AccountSubpage && window.AccountSubpage.fromAccountPage()) {
      openDeletePage(user);
      return;
    }
    closeMenu();

    let note = null;
    for (;;) {
      const answer = await askToDelete(user, note);
      if (answer === null) return;

      const result = user.has_password
        ? await sendJson('/api/account', 'DELETE', { password: answer })
        : await sendJson('/api/account', 'DELETE');
      if (isOk(result)) { endSession(); tellDeletionDate(result.data); return; }
      if (result.status === HTTP_UNAUTHORIZED) { endExpiredSession(); return; }
      if (result.status === HTTP_FORBIDDEN && errorCode(result) === 'wrong_password') {
        note = TEXT.WRONG_PASSWORD;
        continue;
      }
      const message = result.status === HTTP_TOO_MANY_REQUESTS ? TEXT.TOO_MANY : failureMessage(result);
      await Dialog.open({ heading: 'Delete account', message, confirmLabel: 'OK' });
      return;
    }
  }

  changeButton.addEventListener('click', openPasswordBox);
  cancelButton.addEventListener('click', cancelPasswordBox);
  overlay.addEventListener('click', event => {
    if (event.target === overlay) cancelPasswordBox();
  });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); cancelPasswordBox(); }
  });
  form.addEventListener('submit', submitChange);
  addButton.addEventListener('click', sendPasswordLink);
  document.getElementById('password-page-back').addEventListener('click', cancelPasswordBox);
  deleteButton.addEventListener('click', deleteAccount);
  deleteForm.addEventListener('submit', submitDeletePage);
  deleteInput.addEventListener('input', updateDeleteConfirm);
  document.getElementById('delete-page-back').addEventListener('click', backFromDeletePage);
  deleteOverlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); backFromDeletePage(); }
  });
  // After the page is in place: opening a page clears the notice strip.
  document.addEventListener('notebook-opened', showKeptNotice);

  window.showAccountSecurity = showAccountSecurity;
  window.closePasswordBox = closePasswordBox;
  window.closeDeletePage = closeDeletePage;
  window.setDeleteNotice = setDeleteNotice;
})();
