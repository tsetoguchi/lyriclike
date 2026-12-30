const GOOGLE_SIGN_IN_URL = '/api/auth/google/start';
const APPLE_SIGN_IN_URL = '/api/auth/apple/start';
// Set once this device has reported a signed-in visit to analytics.
const FIRST_SIGN_IN_KEY = 'first_sign_in_tracked';
// The server counts a visit once per person per UTC day, when the page asks
// /api/me who is signed in (functions/api/me.js).
const DAY_MS = 24 * 60 * 60 * 1000;
// Coming back to the page after this long asks the server again, so a
// change made elsewhere (a friend's invite earning a reward) shows up.
const RETURN_CHECK_MS = 60 * 1000;
// Sent after the account's numbers were brought up to date, so extensions
// can redraw what depends on them.
const ACCOUNT_REFRESHED_EVENT = 'account-refreshed';
// How long the account menu waits for its password item before showing
// anyway, so a slow connection still answers the click.
const ACCOUNT_OPEN_WAIT_MS = 600;
// Hide My Email gives the site a made-up address the person never saw, so it
// is not shown back to them as who they are.
const APPLE_RELAY_DOMAIN = '@privaterelay.appleid.com';
// The sidebar's name for a hidden Apple address whose name was not shared.
const ACCOUNT_NAME_FALLBACK = 'Account';
const SIGNED_OUT_STATUS = 401;
const LOGGED_OUT_MESSAGE = 'You were logged out. Log in to get back to your songs.';

const accountButton = document.getElementById('account-settings-btn');
const accountMenu = document.getElementById('account-menu');
// The account sits at the sidebar's foot whenever the sidebar is showing,
// and at the foot of the folded rail otherwise. The phone start screen
// (hub.js) keeps it in its top bar, which is the header. Phones always show
// the sidebar's, since they have no rail.
const HUB_CLASS = 'is-hub';
const SIDEBAR_OPEN_CLASS = 'sidebar-open';

function accountHome() {
  if (document.documentElement.classList.contains(HUB_CLASS)) {
    return document.getElementById('user-area');
  }
  const isSidebarShowing = isMobileView()
    || document.body.classList.contains(SIDEBAR_OPEN_CLASS);
  return document.getElementById(isSidebarShowing ? 'sidebar-account-slot' : 'rail-account-slot');
}

// The menu covers the screen, as a page on a phone and as a window over the
// dimmed editor elsewhere (styles.css). It lives in the body: the sidebar's
// glass would hold a fixed box inside the sidebar.
document.body.appendChild(accountMenu);

// Tells the extension script, which keeps its button beside the account.
function placeAccountMenu() {
  const userInfo = document.getElementById('user-info');
  const home = accountHome();
  if (userInfo.parentElement === home) return;
  if (isAccountMenuOpen()) closeAccountMenu();
  home.appendChild(userInfo);
  document.dispatchEvent(new Event('account-placed'));
}
MOBILE_VIEW_QUERY.addEventListener('change', () => {
  if (isAccountMenuOpen()) closeAccountMenu();
  placeAccountMenu();
});
document.addEventListener('sidebar-change', placeAccountMenu);
placeAccountMenu();

// When the server last answered for a signed-in person, or null.
let lastCheckedAt = null;

function utcDay(ms) {
  return Math.floor(ms / DAY_MS);
}

function noteCounted() {
  lastCheckedAt = Date.now();
}

// How long to wait before asking again who is signed in, when no answer came.
// The last wait repeats.
const SIGN_IN_RETRY_MS = [2000, 5000, 15000, 60000];
let signInTries = 0;
let signInRetryTimer = null;

let isLoggedOutNoticeUp = false;

// A sign-in that ran out leaves the notebook looking empty, so the page says
// why. It has no button of its own: the page's Log in is on screen already.
// Logging out on purpose forgets the account first, so it never leads here.
function showLoggedOutNotice() {
  if (window.currentUser) return;
  isLoggedOutNoticeUp = true;
  trackEvent('logged_out_notice_shown');
  PageNotice.show(LOGGED_OUT_MESSAGE);
}

function hideLoggedOutNotice() {
  if (!isLoggedOutNoticeUp) return;
  isLoggedOutNoticeUp = false;
  PageNotice.hide();
}

// The answer can beat storage.js, which clears any notice as it puts the
// first page on screen.
function whenPageIsUp(callback) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', callback, { once: true });
  } else {
    callback();
  }
}

async function initAuth() {
  try {
    const res = await fetch('/api/me');
    if (res.ok) {
      noteCounted();
      const user = await res.json();
      showUser(user);
    } else if (res.status === SIGNED_OUT_STATUS) {
      const hasRunOut = Boolean(window.wasSignedIn && window.wasSignedIn());
      // Only a real answer forgets the account: offline, the splash
      // (splash.js) still shows next time.
      if (window.rememberSignedIn) window.rememberSignedIn(false);
      showSignIn(await res.json().catch(() => null));
      if (hasRunOut) whenPageIsUp(showLoggedOutNotice);
    } else {
      waitForSignInAnswer();
    }
  } catch {
    waitForSignInAnswer();
  }
}

// No answer yet (offline, or the server had a problem). The page works as if
// signed out meanwhile, and asks again: a signed-in writer would otherwise
// look logged out, with nothing saving, until they reloaded.
function waitForSignInAnswer() {
  if (window.currentUser !== null) showSignIn();
  const delay = SIGN_IN_RETRY_MS[Math.min(signInTries, SIGN_IN_RETRY_MS.length - 1)];
  signInTries += 1;
  signInRetryTimer = setTimeout(askWhoIsSignedInAgain, delay);
  window.addEventListener('online', askWhoIsSignedInAgain, { once: true });
}

// Someone who signed in by hand meanwhile needs no second answer.
function askWhoIsSignedInAgain() {
  if (signInRetryTimer === null) return;
  clearTimeout(signInRetryTimer);
  signInRetryTimer = null;
  if (!window.currentUser) initAuth();
}

// Asked again after something on the server changed the account, such as a
// purchase in the iOS app. Only the account's numbers and the page count are
// redrawn; the page being written is left alone. The same object is kept, so
// code waiting on a check of this account still matches it. Any failure, or
// a different account by now, changes nothing.
async function refreshCurrentUser() {
  const user = window.currentUser;
  if (!user) return;
  try {
    const res = await fetch('/api/me');
    if (!res.ok) return;
    noteCounted();
    const fresh = await res.json();
    if (window.currentUser !== user || fresh.email !== user.email) return;
    Object.assign(user, fresh);
    if (window.NotebookList) window.NotebookList.refreshPageCount();
    document.dispatchEvent(new Event(ACCOUNT_REFRESHED_EVENT));
  } catch {
    // Offline: the next sign-in check catches up.
  }
}

// The page asks only as it loads, but the iPhone app, or a tab left open,
// can sit in the background for a long time. Coming back asks again: on a
// new UTC day, so that return is counted like a fresh open, and after a
// minute away, so a reward or a purchase made meanwhile shows without a
// reload.
function refreshOnReturn() {
  if (document.visibilityState !== 'visible' || !window.currentUser) return;
  const now = Date.now();
  const isNewDay = lastCheckedAt === null || utcDay(now) > utcDay(lastCheckedAt);
  if (!isNewDay && now - lastCheckedAt < RETURN_CHECK_MS) return;
  refreshCurrentUser();
}

// The phone's extra Log in buttons wait, hidden, until the sign-in check
// answers, so a signed-in writer never sees them flash. For a visitor the
// page's own Log in is there sooner (page-head-boot.js).
const EXTRA_SIGN_IN_IDS = ['sign-in-btn-phone', 'sidebar-sign-in'];

function extraSignInButtons() {
  return EXTRA_SIGN_IN_IDS.map((id) => document.getElementById(id)).filter(Boolean);
}

function showSignInButtons(show) {
  extraSignInButtons().forEach((button) => {
    button.hidden = !show;
  });
}

function showUser(user) {
  window.currentUser = user;
  hideLoggedOutNotice();
  if (window.rememberSignedIn) window.rememberSignedIn(true);
  window.setSignedInProperty(true);
  trackEventOnce(FIRST_SIGN_IN_KEY, 'first_sign_in');
  document.dispatchEvent(new Event('auth-checked'));
  document.body.classList.add('signed-in');
  showSignInButtons(false);
  document.getElementById('signed-out-actions').style.display = 'none';
  document.getElementById('user-info').style.display = '';
  drawAccountInitial(user);
  // The sidebar shows the notebook's pages once it knows whose they are.
  if (window.openNotebook) window.openNotebook();
}

// signedOut is /api/me's 401 answer, when there is one. It names the site's
// extension script, which runs for visitors too.
function showSignIn(signedOut = null) {
  window.currentUser = null;
  if (signedOut) window.signedOutScriptUrl = signedOut.extension_script_url;
  window.setSignedInProperty(false);
  document.dispatchEvent(new Event('auth-checked'));
  document.body.classList.remove('signed-in');
  showSignInButtons(true);
  document.getElementById('signed-out-actions').style.display = '';
  document.getElementById('user-info').style.display = 'none';
  if (window.NotebookList) window.NotebookList.load();
}

function hasHiddenAppleEmail(user) {
  const email = (user && user.email) || '';
  return email.toLowerCase().endsWith(APPLE_RELAY_DOMAIN);
}

// What the menu says the account is: the address, or for a hidden Apple one,
// the person's name (empty when Apple did not share it).
function accountWho(user) {
  if (hasHiddenAppleEmail(user)) {
    return { line: (user.name || '').trim() };
  }
  return { line: (user && user.email) || '' };
}

// The first letter of what the menu shows stands for the account in the
// header. Empty for a hidden Apple address with no name.
function accountInitial(user) {
  return accountWho(user).line.charAt(0).toUpperCase();
}

// The name beside the account in the sidebar: the shared name, or the
// address before the @, which fits the narrow row better than all of it.
function accountName(user) {
  const line = accountWho(user).line;
  const name = hasHiddenAppleEmail(user) ? line : line.split('@')[0];
  return name || ACCOUNT_NAME_FALLBACK;
}

// The Google photo, when the account has one, covers the letter. If it fails
// to load, it goes and the letter shows again. No referrer goes with it:
// Google's photo host turns some requests away when one does.
function drawAccountPhoto(slot, url) {
  slot.classList.remove('has-photo');
  if (!url) return;
  const photo = document.createElement('img');
  photo.className = 'account-photo';
  photo.alt = '';
  photo.referrerPolicy = 'no-referrer';
  photo.addEventListener('error', () => {
    photo.remove();
    slot.classList.remove('has-photo');
  });
  photo.src = url;
  slot.appendChild(photo);
  slot.classList.add('has-photo');
}

// With no letter to show, the Apple logo from the sign-in button stands in.
function drawAccountInitial(user) {
  document.getElementById('account-name').textContent = accountName(user);
  const slot = document.getElementById('account-initial');
  slot.textContent = accountInitial(user);
  drawAccountPhoto(slot, user && user.avatar_url);
  if (slot.textContent || !hasHiddenAppleEmail(user)) return;
  const logo = document.querySelector('#auth-apple svg');
  if (logo) slot.appendChild(logo.cloneNode(true));
}

// The account page's top: the account's circle drawn big, its name, and the
// address it signed in with. account-photo.js calls it again after a new photo,
// and to put the saved photo back when a picked one is cancelled.
function drawAccountPageWho(who = accountWho(window.currentUser)) {
  const avatar = document.getElementById('account-page-avatar');
  const initial = document.getElementById('account-initial');
  avatar.replaceChildren(...[...initial.childNodes].map((node) => node.cloneNode(true)));
  avatar.classList.toggle('has-photo', initial.classList.contains('has-photo'));
  // Only a photo picked here can be removed; the Google one comes from Google.
  const photo = window.currentUser && window.currentUser.avatar_url;
  document.getElementById('account-photo-remove').hidden = !(photo && photo.startsWith('data:'));
  // The saved photo is back in the circle, so a picked one waiting for Save is dropped.
  document.getElementById('account-photo-confirm').hidden = true;
  document.getElementById('account-page-name').textContent = document.getElementById('account-name').textContent;
  document.getElementById('account-page-email').textContent = who.line;
}

function isAccountMenuOpen() {
  return !accountMenu.hidden;
}

// Shows once the password item is settled, so the menu opens at its full
// size instead of growing under the reader.
async function openAccountMenu() {
  const who = accountWho(window.currentUser);
  drawAccountPageWho(who);
  if (window.showAccountSecurity) {
    const settled = window.showAccountSecurity(window.currentUser);
    await Promise.race([settled, new Promise(done => setTimeout(done, ACCOUNT_OPEN_WAIT_MS))]);
  }
  accountMenu.hidden = false;
  accountButton.setAttribute('aria-expanded', 'true');
}

function closeAccountMenu() {
  accountMenu.hidden = true;
  accountButton.setAttribute('aria-expanded', 'false');
}

function toggleAccountMenu() {
  if (isAccountMenuOpen()) closeAccountMenu();
  else openAccountMenu();
}

// A click anywhere else closes the menu, as the sort menu does.
// A page opened from the account page (account-subpage.js) is part of it, and
// so is a question asked over it (dialog.js): Cancel goes back to the menu.
function closeAccountMenuOnOutsideClick(event) {
  if (!isAccountMenuOpen() || event.target.closest('.account-menu, #account-menu, .is-page, #dialog-overlay')) return;
  closeAccountMenu();
}

// Escape on a page over the account page goes back to it, and no further.
// That page's own handler closes it first and marks the key as used.
function closeAccountMenuOnEscape(event) {
  if (event.key !== 'Escape' || event.defaultPrevented || !isAccountMenuOpen()) return;
  if (window.AccountSubpage && window.AccountSubpage.isOpen()) return;
  closeAccountMenu();
  accountButton.focus();
}

// Sign-in in the app ended without a session (native-shell.js).
document.addEventListener('native-sign-in-failed', () => {
  PageNotice.show('Sign-in did not finish. Try again.');
});

// The invite code this visitor came with (friend-invite.js), or null. It goes
// to the server with the sign-in, so the account takes it as it is made even
// if the sign-in ends in another browser.
function pendingInvite() {
  return typeof window.pendingInviteCode === 'function' ? window.pendingInviteCode() : null;
}

function withInvite(url) {
  const invite = pendingInvite();
  return invite ? `${url}?invite=${invite}` : url;
}

function leaveForSignIn(url) {
  if (window.noteSignInStarted) window.noteSignInStarted();
  window.location.href = withInvite(url);
}

// Signing in with Google is also how an account is made: the first visit
// creates it.
function startSignIn() {
  trackEvent('google_sign_in_started');
  // The system browser runs Google sign-in in the apps; a webview can't.
  if (window.NativeShell.isNative) {
    window.NativeShell.startGoogleSignIn({ invite: pendingInvite() });
    return;
  }
  leaveForSignIn(GOOGLE_SIGN_IN_URL);
}

// Sign in with Apple. The iOS app shows the system sheet; the website goes to
// Apple's page. auth-forms.js decides where the button is offered.
function startAppleSignIn() {
  trackEvent('apple_sign_in_started');
  if (window.NativeShell.isNative) {
    window.NativeShell.startAppleSignIn({ invite: pendingInvite() });
    return;
  }
  leaveForSignIn(APPLE_SIGN_IN_URL);
}

// The modal (auth-forms.js) offers Google and, when it is switched on, email
// and password. It asks for the email first and works out from it whether this
// is a log in or a sign up, so every button opens the same step. Without the
// modal, they go straight to Google, which is also how an account is made.
function openSignIn(entry) {
  trackEvent('auth_opened', { entry });
  if (window.openAuthModal) window.openAuthModal();
  else startSignIn();
}

document.getElementById('sign-in-btn').addEventListener('click', () => openSignIn('log_in'));
document.getElementById('sign-up-btn').addEventListener('click', () => openSignIn('sign_up'));
// The phone's other ways in: Log in on the page's top row and at the foot
// of the Notebook menu. Each names its spot, so the count tells them apart.
extraSignInButtons().forEach((button) => {
  button.addEventListener('click', () => openSignIn(button.dataset.signIn));
});

function showEarlySignIn() {
  document.getElementById('sign-in-btn-phone').classList.remove('is-early');
}

// Not before every script has run: the tap needs auth-forms.js, and a page
// still loading is too busy to draw the fade.
whenPageIsUp(showEarlySignIn);

// An explicit sign-out or a deleted account leaves nothing of the account on
// screen. An expired session does not come through here, so writing that
// has not been saved yet survives it.
function endSession() {
  if (window.rememberSignedIn) window.rememberSignedIn(false);
  closeAccountMenu();
  if (window.closePasswordBox) window.closePasswordBox();
  showSignIn();
  if (window.OpenPage) window.OpenPage.clear();
}

// Logging out ends the session on the server, so it needs a connection:
// without one this device would only look logged out.
async function signOut() {
  if (navigator.onLine === false) return tellSignOutOffline();
  // One box at a time: the settings window steps aside for the question. The
  // phone's page stays under it.
  if (!isMobileView()) closeAccountMenu();
  const answer = await Dialog.open({
    heading: 'Log out',
    message: 'Are you sure you want to log out?',
    confirmLabel: 'Log out',
  });
  if (answer !== true) return;
  const button = document.getElementById('settings-sign-out-btn');
  button.disabled = true;
  try {
    // Live words still on their way get a moment to save (storage.js).
    if (window.OpenPage && !await window.OpenPage.confirmSignOut()) return;
    const res = await sendLogout();
    if (res && res.ok) endSession();
    else await tellSignOutFailed(res);
  } finally {
    button.disabled = false;
  }
}

// The server's answer, or null when the request itself failed.
async function sendLogout() {
  try {
    return await fetch('/api/auth/logout', { method: 'POST' });
  } catch {
    return null;
  }
}

// Still signed in: a session the server kept would be back on the next load,
// so the page must not look logged out.
function tellSignOutFailed(res) {
  closeAccountMenu();
  return window.OpenPage ? window.OpenPage.tellRequestFailed(res) : undefined;
}

function tellSignOutOffline() {
  closeAccountMenu();
  return window.OpenPage ? window.OpenPage.tellOffline() : undefined;
}

document.getElementById('settings-sign-out-btn').addEventListener('click', signOut);

accountButton.addEventListener('click', toggleAccountMenu);
document.getElementById('account-page-close').addEventListener('click', () => {
  closeAccountMenu();
  accountButton.focus({ preventScroll: true });
});
// On the document: sending a password link disables its item, focus falls
// to the body, and Escape still has to close the menu.
document.addEventListener('keydown', closeAccountMenuOnEscape);
document.addEventListener('click', closeAccountMenuOnOutsideClick);
document.addEventListener('visibilitychange', refreshOnReturn);

window.handleSessionExpired = showSignIn;
window.closeAccountMenu = closeAccountMenu;
window.startSignIn = startSignIn;
window.startAppleSignIn = startAppleSignIn;
window.refreshCurrentUser = refreshCurrentUser;

initAuth();
