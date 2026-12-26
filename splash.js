// A visit opens on the logo and fades into the page once it is in place, so
// its parts arrive together instead of one at a time. A signed-in visit waits
// for the notebook, the rhymes and any extension items. Every launch of the
// phone app gets it too, and so does the way back from signing in: a new user's sample verse, its counts and its button
// used to land one after another and shove each other around. The session
// cookie cannot be read from here, so a note left at sign-in says who is
// expected. This runs in the head, before the page is drawn, and catches
// 'auth-checked' however early it comes.
(function showSplashUntilReady(root) {
  'use strict';

  const SIGNED_IN_HINT_KEY = 'signed_in_hint';
  // Kept for this tab alone, from leaving for Google or Apple to coming back.
  const SIGN_IN_STARTED_KEY = 'sign_in_started';
  const SPLASH_CLASS = 'is-splashing';
  const FADING_CLASS = 'is-splash-fading';
  // hub-gate.js reads this: only an expected account may open on the hub.
  const EXPECTS_ACCOUNT_CLASS = 'expects-account';
  const NOTEBOOK_OPENED_EVENT = 'notebook-opened';
  const LIFTED_EVENT = 'splash-lifted';
  // In the iPhone app the page's top padding (the clock's strip) reads 0 until
  // iOS says how tall it is, a few frames in. Where there is none, the wait ends,
  // counted from when the page was requested.
  const MAX_STRIP_WAIT_MS = 1500;
  const IOS_PLATFORM = 'ios';
  // Counted from when the page was requested.
  const MIN_SHOW_MS = 600;
  const MAX_SHOW_MS = 3000;
  // The song gets longer: without it the page reads as if it were gone.
  const MAX_SONG_WAIT_MS = 9000;
  // The fade's length in styles.css.
  const FADE_TOKEN = '--duration-slow';

  // auth.js calls this with every sign-in answer.
  function rememberSignedIn(isSignedIn) {
    try {
      if (isSignedIn) localStorage.setItem(SIGNED_IN_HINT_KEY, '1');
      else localStorage.removeItem(SIGNED_IN_HINT_KEY);
    } catch {}
  }

  function wasSignedIn() {
    try {
      return localStorage.getItem(SIGNED_IN_HINT_KEY) === '1';
    } catch {
      return false;
    }
  }

  // auth.js calls this as it sends the writer to Google or Apple. The page they
  // come back to would otherwise draw Log in and a blank page first, then
  // swap both once the server says who they are.
  function noteSignInStarted() {
    try {
      sessionStorage.setItem(SIGN_IN_STARTED_KEY, '1');
    } catch {}
  }

  // Good for one page load, so a sign-in given up halfway costs one splash.
  function takeSignInStarted() {
    try {
      const wasStarted = sessionStorage.getItem(SIGN_IN_STARTED_KEY) !== null;
      sessionStorage.removeItem(SIGN_IN_STARTED_KEY);
      return wasStarted;
    } catch {
      return false;
    }
  }

  // native-shell.js runs just before this file and sets NativeShell.
  function isAppLaunch() {
    return Boolean(root.NativeShell && root.NativeShell.isNative);
  }

  function nextEvent(name) {
    return new Promise(done => document.addEventListener(name, done, { once: true }));
  }

  function waitUntil(ms) {
    return new Promise(done => setTimeout(done, Math.max(0, ms - performance.now())));
  }

  // Lets the last render reach the screen before the logo lifts.
  function nextPaint() {
    return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  }

  function rhymesSettled() {
    return typeof root.rhymeDataSettled === 'function' ? root.rhymeDataSettled() : null;
  }

  function extensionsSettled() {
    const hooks = root.siteExtensions;
    return hooks && typeof hooks.whenSettled === 'function' ? hooks.whenSettled() : null;
  }

  function fontsReady() {
    return document.fonts ? document.fonts.ready : null;
  }

  function hasClockStrip() {
    const content = document.getElementById('app-content');
    return Boolean(content) && parseFloat(root.getComputedStyle(content).paddingTop) > 0;
  }

  function clockStripSettled() {
    if (!isAppLaunch() || root.NativeShell.platform !== IOS_PLATFORM) return null;
    return new Promise(done => {
      function look() {
        if (hasClockStrip() || performance.now() >= MAX_STRIP_WAIT_MS) done();
        else requestAnimationFrame(look);
      }
      look();
    });
  }

  async function whenAccountPageReady(authChecked, notebookOpened, scriptsReady) {
    await Promise.all([authChecked, scriptsReady]);
    if (!root.currentUser) return;
    await Promise.all([notebookOpened, rhymesSettled(), extensionsSettled(), fontsReady(), clockStripSettled()]);
  }

  // Words kept on this device show at once; the example is not the writer's.
  function hasWritersWords() {
    const lyrics = document.getElementById('lyrics');
    if (!lyrics || lyrics.value === '') return false;
    return !(typeof root.isSampleShowing === 'function' && root.isSampleShowing());
  }

  async function whenSongArrived(authChecked, notebookOpened) {
    await authChecked;
    if (root.currentUser) await notebookOpened;
  }

  // The rhymes and the rest may land after the logo lifts, but not the song.
  async function whenWaitedEnough(expectsAccount, songArrived) {
    await waitUntil(MAX_SHOW_MS);
    if (!expectsAccount || hasWritersWords()) return;
    await Promise.race([songArrived.then(nextPaint), waitUntil(MAX_SONG_WAIT_MS)]);
  }

  // A signed-out page needs no answer from the server, which is a phone
  // network away in the app: the sample is drawn once every script has run.
  async function whenGuestPageReady(scriptsReady) {
    await scriptsReady;
    await Promise.all([rhymesSettled(), fontsReady(), clockStripSettled()]);
  }

  function reveal() {
    const html = document.documentElement;
    if (!html.classList.contains(SPLASH_CLASS) || html.classList.contains(FADING_CLASS)) return;
    html.classList.add(FADING_CLASS);
    document.dispatchEvent(new Event(LIFTED_EVENT));
    setTimeout(() => html.classList.remove(SPLASH_CLASS, FADING_CLASS), readMotionMs(FADE_TOKEN));
  }

  function startSplash(expectsAccount) {
    const html = document.documentElement;
    html.classList.add(SPLASH_CLASS);
    if (expectsAccount) html.classList.add(EXPECTS_ACCOUNT_CLASS);
    const authChecked = nextEvent('auth-checked');
    const notebookOpened = nextEvent(NOTEBOOK_OPENED_EVENT);
    const scriptsReady = nextEvent('DOMContentLoaded');
    const ready = expectsAccount
      ? whenAccountPageReady(authChecked, notebookOpened, scriptsReady)
      : whenGuestPageReady(scriptsReady);
    Promise.all([ready, waitUntil(MIN_SHOW_MS)]).then(nextPaint).then(reveal, reveal);
    whenWaitedEnough(expectsAccount, whenSongArrived(authChecked, notebookOpened)).then(reveal);
  }

  root.rememberSignedIn = rememberSignedIn;
  root.wasSignedIn = wasSignedIn;
  root.noteSignInStarted = noteSignInStarted;
  const isBackFromSignIn = takeSignInStarted();
  const expectsAccount = wasSignedIn() || isBackFromSignIn;
  if (expectsAccount || isAppLaunch()) startSplash(expectsAccount);
})(this);
