// The sign-in modal. It opens on one step for everyone: Google, or an email
// address. The server then says what that address needs next: its password,
// a new password to create the account, or Google. Then come the views that
// emailed links open: confirming a signup (#signup_token=, read by
// auth-link.js) and setting a new password (#reset_token=). With passwords
// switched off on the server, the modal shows only Google.
(function initAuthForms() {
  'use strict';

  const METHODS_URL = '/api/auth/methods';
  const LOOKUP_URL = '/api/auth/lookup';
  const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  const TURNSTILE_WAIT_MS = 60000;
  const FOCUS_DELAY_MS = 50;
  // How long a tap on Log in waits for a late answer about what to offer.
  const METHODS_WAIT_MS = 150;
  const LATE_FADE_TOKEN = '--duration-fast';
  const LATE_FADE_EASE_TOKEN = '--ease-standard';
  // The overlay's fade out in styles.css, waited out before it is hidden.
  const CLOSE_FADE_TOKEN = '--duration-base';
  const MIN_PASSWORD_LENGTH = 8;
  const MAX_PASSWORD_LENGTH = 256;
  const MAX_EMAIL_LENGTH = 254;
  const INVITE_CODE_PATTERN = /^[0-9a-f]{10}$/;
  const MIN_LOCAL_PART_LENGTH = 4;
  // While "Check your email" is up, this tab asks every so often whether the
  // account exists yet. The cap keeps it inside the lookup endpoint's limit.
  const CONFIRM_CHECK_MS = 90000;
  const CONFIRM_CHECK_MIN_GAP_MS = 15000;
  const MAX_CONFIRM_CHECKS = 20;
  const NEXT_PASSWORD = 'password';
  const IOS_PLATFORM = 'ios';
  const WEB_PLATFORM = 'web';
  // "Open mail app" links. iOS has no link to "the default mail app", so
  // Gmail and Outlook addresses go to their own app (in the iOS app, when
  // it is installed) or their web inbox (in Safari, which can't tell what
  // is installed). Everyone else gets Apple Mail. Android asks for the
  // default mail app, but only Chrome-style browsers read intent: links, so
  // the Android app (a plain webview) does not show the button.
  const IOS_MAIL_URL = 'message://';
  const ANDROID_MAIL_URL = 'intent:#Intent;action=android.intent.action.MAIN;'
    + 'category=android.intent.category.APP_EMAIL;launchFlags=0x10000000;end';
  const MAIL_PROVIDERS = Object.freeze([
    { domains: /^(gmail|googlemail)\.com$/, app: 'googlegmail://', web: 'https://mail.google.com/mail/' },
    { domains: /^(outlook|hotmail|live|msn)\.[a-z.]+$/, app: 'ms-outlook://', web: 'https://outlook.live.com/mail/' },
  ]);

  const HTTP_OK = 200;
  const HTTP_CREATED = 201;
  const HTTP_ACCEPTED = 202;
  const HTTP_UNAUTHORIZED = 401;
  const HTTP_CONFLICT = 409;
  const HTTP_CAPTCHA_REQUIRED = 428;
  const NETWORK_FAILURE = 0;
  // The request never went out because the security check failed first.
  const CHECK_FAILURE = -1;

  const TEXT = Object.freeze({
    FAILED: 'Something went wrong. Try again.',
    OFFLINE: "Couldn't reach LyricLike. Check your connection and try again.",
    CHECK_FAILED: "The security check didn't finish. Try again.",
    NEED_EMAIL: 'Enter a valid email address.',
    NEED_PASSWORD: 'Enter your password.',
    WRONG_PASSWORD: "That password isn't right. Try again or reset it.",
    TOO_SHORT: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    TOO_LONG: `Use at most ${MAX_PASSWORD_LENGTH} characters.`,
    HAS_EMAIL: "Don't use your email address in your password.",
    SENT: 'Sent',
    LINK_USED_SIGNED_IN: "That link was already used. You're signed in.",
    RESET_LINK_LIFETIME: 'The link works for 30 minutes.',
    // The sending domain is new, and some inboxes (Outlook first) file its
    // mail as junk until it has a reputation.
    CHECK_JUNK: 'Not there? Check your junk folder.',
    OPEN_SIGNUP_LINK: 'Open the link we sent to finish signing up.',
  });

  const VIEW = Object.freeze({
    START: 'start',
    SIGN_IN: 'sign-in',
    GOOGLE_ONLY: 'google-only',
    APPLE_ONLY: 'apple-only',
    SIGN_UP: 'sign-up',
    CHECK_EMAIL: 'check-email',
    FORGOT: 'forgot',
    FORGOT_SENT: 'forgot-sent',
    CONFIRM: 'confirm',
    RESET: 'reset',
  });

  // What each view shows. `email` is 'field' for the input, 'shown' for the
  // address as text with Edit beside it, 'text' for the address alone, or
  // false; `password` is the field's
  // autocomplete value, or null for no password field; `turnstile` is the
  // action the widget runs for.
  const VIEWS = Object.freeze({
    [VIEW.START]: {
      title: 'Log in or sign up', google: true, apple: true, email: 'field', password: null,
      message: 'Save every page you write and open it on any device.',
      submit: 'Continue', links: [], turnstile: null,
    },
    [VIEW.SIGN_IN]: {
      title: 'Enter your password', google: false, email: 'shown', password: 'current-password',
      passwordLabel: 'Password', hint: false, submit: 'Log in', links: ['forgot'],
      turnstile: null,
    },
    [VIEW.SIGN_UP]: {
      title: 'Create a password', google: false, email: 'shown', password: 'new-password',
      passwordLabel: 'Password', hint: true, submit: 'Create account', links: [],
      turnstile: 'signup',
    },
    [VIEW.GOOGLE_ONLY]: {
      title: 'Log in with Google', google: true, email: 'shown', password: null,
      message: 'This account uses Google to log in.',
      submit: null, links: [], turnstile: null,
    },
    [VIEW.APPLE_ONLY]: {
      title: 'Log in with Apple', google: false, apple: true, email: 'shown', password: null,
      message: 'This account uses Sign in with Apple. Open the LyricLike app on your '
        + 'iPhone to log in, or reset your password to log in here.',
      appleMessage: 'This account uses Sign in with Apple.',
      submit: null, links: ['forgot'], turnstile: null,
    },
    [VIEW.CHECK_EMAIL]: {
      title: 'Check your email', google: false, email: 'text', password: null,
      submit: null, links: ['resend'], turnstile: 'signup', openMail: true,
    },
    [VIEW.FORGOT]: {
      title: 'Reset password', google: false, email: 'field', password: null,
      message: "Enter your email and we'll send you a link to set a new password.",
      submit: 'Send reset link', links: ['back'], turnstile: 'forgot',
    },
    [VIEW.FORGOT_SENT]: {
      title: 'Check your email', google: false, email: false, password: null,
      submit: null, links: ['back'], turnstile: null, openMail: true,
    },
    [VIEW.CONFIRM]: {
      title: 'Almost done', google: false, email: false, password: 'current-password',
      passwordLabel: 'Password', hint: false,
      message: 'Enter your password to finish signing up.',
      submit: 'Finish signing up', links: [], turnstile: null,
    },
    [VIEW.RESET]: {
      title: 'Set a new password', google: false, email: false, password: 'new-password',
      passwordLabel: 'New password', hint: true, submit: 'Set password', links: [],
      turnstile: null,
    },
  });

  const overlay = document.getElementById('auth-overlay');
  const form = document.getElementById('auth-form');
  const emailInput = document.getElementById('auth-email');
  const emailShown = document.getElementById('auth-email-shown');
  const editEmailButton = document.querySelector(
    '#auth-email-shown [data-auth-link="edit-email"]');
  const passwordInput = document.getElementById('auth-password');
  const passwordToggle = document.getElementById('auth-password-toggle');
  const passwordHint = document.getElementById('auth-password-hint');
  const submitButton = document.getElementById('auth-submit');
  const errorEl = document.getElementById('auth-error');
  const messageEl = document.getElementById('auth-message');
  const turnstileEl = document.getElementById('auth-turnstile');
  const linkButtons = Array.from(document.querySelectorAll('[data-auth-link]'));

  let methodsPromise = null;
  let methods = { password: false, apple: true, appleWeb: false, turnstileSiteKey: null };
  let currentView = VIEW.START;
  let linkToken = null;
  // The invite code a confirm link carried, if any.
  let linkInvite = null;
  let pendingSignup = null;
  let loginNeedsCheck = false;
  let lookupNeedsCheck = false;
  let returnFocusTo = null;
  let confirmTimer = null;
  let confirmChecks = 0;
  let lastConfirmCheckAt = 0;
  let busy = false;

  // ── Server ──

  // Answered once per page. A failure reads as "passwords off", which still
  // leaves Google working, and is asked again the next time. Apple stays on
  // unless the server says it is off: where the iOS app offers Google it must
  // offer Apple too (App Review 4.8). The website offers Apple only once the
  // server says it is set up there.
  function loadMethods() {
    if (methodsPromise) return methodsPromise;
    methodsPromise = fetch(METHODS_URL)
      .then(res => (res.ok ? res.json() : null))
      .catch(() => null)
      .then(body => {
        methods = {
          password: Boolean(body && body.password === true),
          apple: !(body && body.apple === false),
          appleWeb: Boolean(body && body.appleWeb === true),
          turnstileSiteKey: body && typeof body.turnstileSiteKey === 'string' ? body.turnstileSiteKey : null,
        };
        if (!body) methodsPromise = null;
        return methods;
      });
    return methodsPromise;
  }

  // Asked before the tap on Log in, so the panel opens on it.
  function loadMethodsForVisitor() {
    if (window.currentUser === null) loadMethods();
  }

  // Resolves with { status, data }. A network failure is status 0, never a throw.
  async function postJson(url, payload) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      return { status: res.status, data };
    } catch {
      return { status: NETWORK_FAILURE, data: null };
    }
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

  // ── Turnstile ──
  // Loaded only when a view needs it. The widget is interaction-only, so most
  // people never see it; the token it hands back is good for one request, so
  // the widget is reset after every submit that used one.

  let turnstileScript = null;
  let widgetId = null;
  let tokenWaiter = null;
  let checkFrame = null;
  let checkAction = null;

  function loadTurnstileScript() {
    if (turnstileScript) return turnstileScript;
    turnstileScript = new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = TURNSTILE_SCRIPT_URL;
      tag.async = true;
      tag.addEventListener('load', () => resolve(window.turnstile));
      tag.addEventListener('error', () => { turnstileScript = null; reject(new Error('turnstile')); });
      document.head.appendChild(tag);
    });
    return turnstileScript;
  }

  function armTokenWaiter() {
    const waiter = {};
    waiter.promise = new Promise((resolve, reject) => {
      waiter.resolve = resolve;
      waiter.reject = reject;
    });
    waiter.promise.catch(() => {});
    tokenWaiter = waiter;
  }

  function checkError(code) {
    const error = new Error('turnstile');
    error.code = code ? String(code) : null;
    return error;
  }

  function rejectToken(code) {
    if (tokenWaiter) tokenWaiter.reject(checkError(code));
  }

  function resolveToken(token) {
    if (tokenWaiter) tokenWaiter.resolve(token);
  }

  // Turnstile runs only on http(s) pages, and the iOS app's pages are
  // capacitor://, so there the check runs in a frame from the website.
  function isFramedCheck() {
    const shell = window.NativeShell;
    return Boolean(shell && shell.isNative && shell.platform === 'ios' && window.TurnstileFrame);
  }

  function mountCheckFrame(action) {
    checkFrame = window.TurnstileFrame.mount({
      window,
      container: turnstileEl,
      siteOrigin: window.NativeShell.siteOrigin,
      siteKey: methods.turnstileSiteKey,
      action,
      onToken: resolveToken,
      onError: rejectToken,
      onExpired: armTokenWaiter,
    });
  }

  async function renderWidget(action) {
    const waiter = tokenWaiter;
    let api;
    try {
      api = await loadTurnstileScript();
    } catch {
      waiter.reject(checkError(null));
      return;
    }
    if (tokenWaiter !== waiter || !api) return;
    widgetId = api.render(turnstileEl, {
      sitekey: methods.turnstileSiteKey,
      action,
      appearance: 'interaction-only',
      theme: 'dark',
      size: 'flexible',
      callback: resolveToken,
      'error-callback': rejectToken,
      'expired-callback': armTokenWaiter,
    });
  }

  async function prepareTurnstile(action) {
    removeTurnstile();
    if (!action || !methods.turnstileSiteKey) return;
    armTokenWaiter();
    checkAction = action;
    if (isFramedCheck()) {
      mountCheckFrame(action);
      return;
    }
    await renderWidget(action);
  }

  // Waits for the widget's token. Null when nothing is armed (no site key);
  // the server then answers captcha_failed and the person sees why.
  async function takeTurnstileToken() {
    if (!tokenWaiter) return null;
    const timeout = new Promise((resolve, reject) => {
      setTimeout(() => reject(new Error('turnstile timeout')), TURNSTILE_WAIT_MS);
    });
    return Promise.race([tokenWaiter.promise, timeout]);
  }

  // A token is good for one request. A fresh frame is a fresh widget.
  function resetTurnstile() {
    if (checkFrame) {
      const action = checkAction;
      removeTurnstile();
      armTokenWaiter();
      checkAction = action;
      mountCheckFrame(action);
      return;
    }
    if (widgetId === null || !window.turnstile) return;
    armTokenWaiter();
    window.turnstile.reset(widgetId);
  }

  function removeTurnstile() {
    tokenWaiter = null;
    checkAction = null;
    if (checkFrame) checkFrame.remove();
    checkFrame = null;
    if (widgetId !== null && window.turnstile) window.turnstile.remove(widgetId);
    widgetId = null;
    turnstileEl.textContent = '';
  }

  // ── Views ──

  function setShown(element, shown) {
    element.hidden = !shown;
  }

  // Only the row of links under the form; Edit comes and goes with the address.
  function showLinks(names) {
    linkButtons.filter(button => button.classList.contains('auth-link')).forEach(button => {
      button.hidden = !names.includes(button.dataset.authLink);
      button.disabled = false;
    });
    const resend = linkButtons.find(button => button.dataset.authLink === 'resend');
    if (resend) resend.textContent = 'Send it again';
  }

  function showMessage(text) {
    messageEl.textContent = text || '';
    messageEl.hidden = !text;
  }

  function setPasswordVisible(visible) {
    passwordInput.type = visible ? 'text' : 'password';
    passwordToggle.setAttribute('aria-pressed', String(visible));
    passwordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
  }

  // With passwords off, every view collapses to Google alone, which is also
  // how an account is made then.
  function describeView(name) {
    if (methods.password) return VIEWS[name];
    return { ...VIEWS[VIEW.START], email: false, submit: null };
  }

  // Sign in with Apple is for the iOS app, unless the server has said it is
  // off, and for the website once the server says it is on. The Android app's
  // webview has no way to show it. The view must also be one that offers it.
  function isAppleOffered(view) {
    const shell = window.NativeShell;
    if (!view.apple || !shell) return false;
    if (shell.platform === IOS_PLATFORM) return methods.apple;
    return shell.platform === WEB_PLATFORM && methods.appleWeb;
  }

  function mailProviderFor(email) {
    const domain = String(email || '').split('@')[1] || '';
    return MAIL_PROVIDERS.find(provider => provider.domains.test(domain.toLowerCase())) || null;
  }

  function appLauncher() {
    const plugins = window.Capacitor && window.Capacitor.Plugins;
    return (plugins && plugins.AppLauncher) || null;
  }

  // An app build from before the launcher plugin has none, and gets Apple Mail.
  async function iosAppMailUrl(provider) {
    const launcher = appLauncher();
    if (!provider || !launcher) return IOS_MAIL_URL;
    try {
      const { value } = await launcher.canOpenUrl({ url: provider.app });
      return value ? provider.app : IOS_MAIL_URL;
    } catch {
      return IOS_MAIL_URL;
    }
  }

  // Phones only: a computer has no one mail app to hand off to. Resolves
  // with null when there is no button to show.
  async function mailAppUrl(email) {
    const shell = window.NativeShell;
    const provider = mailProviderFor(email);
    if (shell && shell.isNative) return shell.platform === IOS_PLATFORM ? iosAppMailUrl(provider) : null;
    const nav = window.navigator;
    const agent = (nav && nav.userAgent) || '';
    // iPadOS Safari calls itself a Mac; touch gives it away.
    const isIpad = /Macintosh/.test(agent) && nav.maxTouchPoints > 1;
    if (/iPhone|iPad|iPod/.test(agent) || isIpad) return provider ? provider.web : IOS_MAIL_URL;
    if (/Android/.test(agent)) return ANDROID_MAIL_URL;
    return null;
  }

  // A web inbox opens in a new tab, so this one keeps waiting for the
  // confirm and signs in by itself when it comes.
  async function showOpenMail(isWanted) {
    const link = document.getElementById('auth-open-mail');
    const view = currentView;
    setShown(link, false);
    if (!isWanted) return;
    const url = await mailAppUrl(emailInput.value.trim());
    if (!url || currentView !== view) return;
    link.setAttribute('href', url);
    if (url.startsWith('https:')) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener');
    } else {
      link.removeAttribute('target');
      link.removeAttribute('rel');
    }
    setShown(link, true);
  }

  // In the app, the plugin opens the mail app; the webview may not hand a
  // non-web link to iOS by itself.
  function openMailApp(event) {
    const launcher = appLauncher();
    const shell = window.NativeShell;
    if (!launcher || !shell || !shell.isNative) return;
    event.preventDefault();
    launcher.openUrl({ url: event.currentTarget.getAttribute('href') }).catch(() => {});
  }

  function showView(name, message) {
    const view = describeView(name);
    const hasApple = isAppleOffered(view);
    currentView = name;
    loginNeedsCheck = false;
    document.getElementById('auth-title').textContent = view.title;
    showMessage(message || (hasApple && view.appleMessage) || view.message);
    setShown(document.getElementById('auth-apple'), hasApple);
    setShown(document.getElementById('auth-google'), view.google);
    setShown(document.getElementById('auth-divider'), (view.google || hasApple) && Boolean(view.submit));
    setShown(form, Boolean(view.submit));
    setShown(document.getElementById('auth-email-field'), view.email === 'field');
    document.getElementById('auth-email-text').textContent = emailInput.value.trim();
    setShown(emailShown, view.email === 'shown' || view.email === 'text');
    setShown(editEmailButton, view.email === 'shown');
    setShown(document.getElementById('auth-password-field'), Boolean(view.password));
    if (view.password) {
      passwordInput.setAttribute('autocomplete', view.password);
      document.querySelector('label[for="auth-password"]').textContent = view.passwordLabel;
      passwordInput.placeholder = view.passwordLabel;
    }
    passwordInput.value = '';
    setPasswordVisible(false);
    setShown(passwordHint, Boolean(view.hint));
    if (view.submit) submitButton.textContent = view.submit;
    showLinks(view.links);
    showOpenMail(Boolean(view.openMail));
    clearError();
    prepareTurnstile(view.turnstile);
  }

  // ── Errors ──

  function clearError() {
    errorEl.textContent = '';
    passwordHint.classList.remove('is-error');
    [emailInput, passwordInput].forEach(input => {
      input.classList.remove('has-error');
      input.removeAttribute('aria-invalid');
    });
  }

  // `field` is the input the problem is about, if any; `hint` adds a second,
  // quieter line under the error.
  function showError(text, field, hint) {
    clearError();
    const line = document.createElement('p');
    line.textContent = text;
    // The policy hint already says this on screen; it only needs announcing.
    if (field === passwordInput && !passwordHint.hidden && text === TEXT.TOO_SHORT) {
      line.className = 'visually-hidden';
    }
    errorEl.appendChild(line);
    if (hint) {
      const extra = document.createElement('p');
      extra.className = 'auth-error-hint';
      extra.textContent = hint;
      errorEl.appendChild(extra);
    }
    if (field) {
      field.classList.add('has-error');
      field.setAttribute('aria-invalid', 'true');
    }
    if (field === passwordInput && !passwordHint.hidden) passwordHint.classList.add('is-error');
  }

  // ── Checks that mirror the server's, so most mistakes never make a request ──

  function isEmailShaped(email) {
    return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  // Returns a message, or null when the password would pass the policy.
  function checkNewPassword(password, email) {
    const length = [...password.normalize('NFKC')].length;
    if (length < MIN_PASSWORD_LENGTH) return TEXT.TOO_SHORT;
    if (length > MAX_PASSWORD_LENGTH) return TEXT.TOO_LONG;
    const localPart = (email || '').split('@')[0].toLowerCase();
    if (localPart.length >= MIN_LOCAL_PART_LENGTH
        && password.normalize('NFKC').toLowerCase().includes(localPart)) {
      return TEXT.HAS_EMAIL;
    }
    return null;
  }

  // Which field a server error code is about.
  function fieldForCode(code) {
    if (code === 'invalid_email') return emailInput;
    if (code === 'too_short' || code === 'too_long' || code === 'has_email'
        || code === 'breached' || code === 'wrong_password') {
      return passwordInput;
    }
    return null;
  }

  // ── Submitting ──

  function setBusy(isBusy) {
    busy = isBusy;
    submitButton.disabled = isBusy;
    submitButton.setAttribute('aria-busy', String(isBusy));
  }

  // The code is Turnstile's own, so a report of this message says what broke.
  function checkFailedText(error) {
    const code = error && error.code;
    return code ? `${TEXT.CHECK_FAILED} (Code ${code}.)` : TEXT.CHECK_FAILED;
  }

  // Runs one request with the Turnstile token when the view has a widget.
  async function postWithCheck(url, payload) {
    let token = null;
    try {
      token = await takeTurnstileToken();
    } catch (error) {
      resetTurnstile();
      return { status: CHECK_FAILURE, data: { error: { message: checkFailedText(error) } } };
    }
    const result = await postJson(url, token ? { ...payload, turnstile: token } : payload);
    if (token) resetTurnstile();
    return result;
  }

  function attemptLogin(payload) {
    return loginNeedsCheck
      ? postWithCheck('/api/auth/login', payload)
      : postJson('/api/auth/login', payload);
  }

  const NEXT_VIEW = Object.freeze({
    'password': VIEW.SIGN_IN,
    'google': VIEW.GOOGLE_ONLY,
    'apple': VIEW.APPLE_ONLY,
    'sign-up': VIEW.SIGN_UP,
  });

  function attemptLookup(payload) {
    return lookupNeedsCheck ? postWithCheck(LOOKUP_URL, payload) : postJson(LOOKUP_URL, payload);
  }

  // The first step: asks the server what this address needs next.
  async function submitStart() {
    const email = emailInput.value.trim();
    if (!isEmailShaped(email)) return showError(TEXT.NEED_EMAIL, emailInput);

    let result = await attemptLookup({ email });
    if (result.status === HTTP_CAPTCHA_REQUIRED && !lookupNeedsCheck) {
      // Many lookups from this IP: pass the check, then retry once.
      lookupNeedsCheck = true;
      showError(failureMessage(result));
      await prepareTurnstile('lookup');
      result = await attemptLookup({ email });
    }

    const next = result.status === HTTP_OK && result.data && NEXT_VIEW[result.data.next];
    if (!next) return showError(failureMessage(result), fieldForCode(errorCode(result)));
    showView(next);
    setTimeout(focusFirstField, FOCUS_DELAY_MS);
    return null;
  }

  async function submitSignIn() {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!isEmailShaped(email)) return showError(TEXT.NEED_EMAIL, emailInput);
    if (!password) return showError(TEXT.NEED_PASSWORD, passwordInput);

    const payload = { email, password };
    let result = await attemptLogin(payload);
    if (result.status === HTTP_CAPTCHA_REQUIRED && !loginNeedsCheck) {
      // Over the all-IPs cap for this address: pass the check, then retry once.
      loginNeedsCheck = true;
      showError(failureMessage(result));
      await prepareTurnstile('login');
      result = await attemptLogin(payload);
    }

    if (result.status === HTTP_OK) return finishSignIn(result.data);
    if (result.status === HTTP_UNAUTHORIZED) return showError(TEXT.WRONG_PASSWORD, passwordInput);
    return showError(failureMessage(result), fieldForCode(errorCode(result)));
  }

  // The invite code (friend-invite.js) rides in the confirm link the server
  // mails, so the account takes it in whatever browser the link opens.
  async function sendSignup(signup) {
    const invite = typeof window.pendingInviteCode === 'function' ? window.pendingInviteCode() : null;
    return postWithCheck('/api/auth/signup', invite ? { ...signup, invite } : signup);
  }

  async function submitSignUp() {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!isEmailShaped(email)) return showError(TEXT.NEED_EMAIL, emailInput);
    const problem = checkNewPassword(password, email);
    if (problem) return showError(problem, passwordInput);

    const result = await sendSignup({ email, password });
    if (result.status !== HTTP_ACCEPTED) {
      return showError(failureMessage(result), fieldForCode(errorCode(result)));
    }
    pendingSignup = { email, password };
    trackEvent('signup_email_sent');
    showView(VIEW.CHECK_EMAIL, `${TEXT.OPEN_SIGNUP_LINK}\n${TEXT.CHECK_JUNK}`);
    watchForConfirm();
    return null;
  }

  // ── Confirmed in another browser ──

  // The link often opens somewhere else, like a phone's mail app. That signs
  // in only there, while the words written before signing up wait in this
  // tab. So this tab signs in too once the account exists, which saves them.
  // It asks the lookup, not the login, since failed logins count against
  // the person's own sign-in limit.
  function isWaitingForConfirm() {
    return currentView === VIEW.CHECK_EMAIL && pendingSignup !== null;
  }

  function watchForConfirm() {
    confirmChecks = 0;
    scheduleConfirmCheck();
  }

  function scheduleConfirmCheck() {
    clearTimeout(confirmTimer);
    if (confirmChecks < MAX_CONFIRM_CHECKS) confirmTimer = setTimeout(checkConfirmed, CONFIRM_CHECK_MS);
  }

  // A hidden tab skips its turn; coming back to it asks again.
  async function checkConfirmed() {
    if (!isWaitingForConfirm() || document.visibilityState !== 'visible') return;
    confirmChecks += 1;
    lastConfirmCheckAt = Date.now();
    const result = await postJson(LOOKUP_URL, { email: pendingSignup.email });
    if (!isWaitingForConfirm()) return;
    const isConfirmed = result.status === HTTP_OK && result.data && result.data.next === NEXT_PASSWORD;
    if (isConfirmed) return logInConfirmed();
    // Over the free lookups, the next one needs a check this tab can't pass.
    if (result.status !== HTTP_CAPTCHA_REQUIRED) scheduleConfirmCheck();
    return null;
  }

  async function logInConfirmed() {
    const result = await postJson('/api/auth/login', pendingSignup);
    if (result.status === HTTP_OK && isWaitingForConfirm()) finishSignIn(result.data);
  }

  function checkConfirmedOnReturn() {
    if (document.visibilityState !== 'visible' || !isWaitingForConfirm()) return;
    if (Date.now() - lastConfirmCheckAt < CONFIRM_CHECK_MIN_GAP_MS) return;
    if (confirmChecks >= MAX_CONFIRM_CHECKS) return;
    clearTimeout(confirmTimer);
    checkConfirmed();
  }

  // "Send it again" submits the same signup again. It then reads "Sent" until
  // the view changes, since the address can only be sent a few an hour.
  async function resendSignup(button) {
    if (!pendingSignup || busy) return;
    busy = true;
    button.disabled = true;
    const result = await sendSignup(pendingSignup);
    busy = false;
    if (result.status === HTTP_ACCEPTED) {
      button.textContent = TEXT.SENT;
      clearError();
      return;
    }
    button.disabled = false;
    showError(failureMessage(result));
  }

  async function submitForgot() {
    const email = emailInput.value.trim();
    if (!isEmailShaped(email)) return showError(TEXT.NEED_EMAIL, emailInput);

    const result = await postWithCheck('/api/auth/password/forgot', { email });
    if (result.status !== HTTP_ACCEPTED) {
      return showError(failureMessage(result), fieldForCode(errorCode(result)));
    }
    const sent = result.data && typeof result.data.message === 'string' ? result.data.message : '';
    showView(VIEW.FORGOT_SENT, `${sent} ${TEXT.RESET_LINK_LIFETIME} ${TEXT.CHECK_JUNK}`.trim());
    return null;
  }

  async function submitConfirm() {
    const password = passwordInput.value;
    if (!password) return showError(TEXT.NEED_PASSWORD, passwordInput);

    const invite = linkInvite;
    const result = await postJson('/api/auth/signup/confirm',
      invite ? { token: linkToken, password, invite } : { token: linkToken, password });
    if (result.status === HTTP_CREATED) {
      // This browser may never have seen the invite link. Kept here too, the
      // friend is told the invite worked once signed in.
      if (invite && typeof window.rememberInviteCode === 'function') window.rememberInviteCode(invite);
      return finishSignIn(result.data);
    }

    const code = errorCode(result);
    // Someone already signed in has an account, so signing up again is no
    // way forward; the close button is.
    if (code === 'invalid_token' && window.currentUser) {
      return endLinkView([], TEXT.LINK_USED_SIGNED_IN);
    }
    if (code === 'invalid_token') return endLinkView(['sign-up-again'], failureMessage(result));
    if (result.status === HTTP_CONFLICT) return endLinkView(['back', 'forgot'], failureMessage(result));
    return showError(failureMessage(result), fieldForCode(code));
  }

  async function submitReset() {
    const password = passwordInput.value;
    const problem = checkNewPassword(password, '');
    if (problem) return showError(problem, passwordInput);

    const result = await postJson('/api/auth/password/reset', { token: linkToken, password });
    if (result.status === HTTP_OK) return finishSignIn(result.data);

    const code = errorCode(result);
    if (code === 'invalid_token') return endLinkView(['new-reset-link'], failureMessage(result));
    return showError(failureMessage(result), fieldForCode(code));
  }

  // A link that can no longer be used leaves nothing to type into. The error
  // lives in the form, so its text moves up to the message line first.
  function endLinkView(links, text) {
    linkToken = null;
    clearError();
    showMessage(text);
    setShown(form, false);
    showLinks(links);
    focusFirstField();
  }

  const SUBMITTERS = Object.freeze({
    [VIEW.START]: submitStart,
    [VIEW.SIGN_IN]: submitSignIn,
    [VIEW.SIGN_UP]: submitSignUp,
    [VIEW.FORGOT]: submitForgot,
    [VIEW.CONFIRM]: submitConfirm,
    [VIEW.RESET]: submitReset,
  });

  async function handleSubmit(event) {
    event.preventDefault();
    const submitter = SUBMITTERS[currentView];
    if (!submitter || busy || !methods.password) return;
    setBusy(true);
    try {
      await submitter();
    } finally {
      setBusy(false);
    }
  }

  // ── Signed in ──

  // The response carries the account, so there is no second /api/me call.
  // showUser sets window.currentUser, which autosave checks before every save.
  // The header switching to Account is the only sign; nothing is announced.
  function finishSignIn(data) {
    const user = data && data.user;
    if (!user || typeof user.email !== 'string') {
      showError(TEXT.FAILED);
      return;
    }
    pendingSignup = null;
    linkToken = null;
    showUser(user);
    closeAuthModal();
  }

  // ── Opening and closing ──

  // Runs on a delay, so the modal may have been closed in the meantime.
  function focusFirstField() {
    if (!overlay.classList.contains('open')) return;
    const candidates = [emailInput, passwordInput, submitButton, document.getElementById('auth-apple'),
      document.getElementById('auth-google'), document.getElementById('auth-open-mail'),
      ...linkButtons, document.getElementById('auth-close')];
    const target = candidates.find(element => element.offsetParent !== null);
    if (target) target.focus();
  }

  // What the late answer adds fades in, over the step the buttons share, as
  // the panel glides to its new height.
  function addLateMethods(message) {
    const parts = ['auth-apple', 'auth-divider', 'auth-form'].map(id => document.getElementById(id));
    const missing = parts.filter(part => part.hidden);
    window.SheetDrag.slideTop(document.getElementById('auth-panel'), () => showView(VIEW.START, message));
    if (window.isMotionReduced()) return;
    missing.filter(part => !part.hidden).forEach(part => {
      part.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: readMotionMs(LATE_FADE_TOKEN),
        easing: readMotionEase(LATE_FADE_EASE_TOKEN),
      });
    });
  }

  // The first step opens without a late answer, offering what always works,
  // and is drawn again with the rest once the answer is in. A view from an
  // emailed link is nothing without its password box, so it waits.
  async function waitForMethods(view, message) {
    const answered = loadMethods();
    if (view !== VIEW.START) {
      await answered;
      return;
    }
    let isLate = false;
    const wait = new Promise(done => setTimeout(() => { isLate = true; done(); }, METHODS_WAIT_MS));
    answered.then(() => {
      if (isLate && overlay.classList.contains('open') && currentView === view) addLateMethods(message);
    });
    await Promise.race([answered, wait]);
  }

  async function openAuthModal(options) {
    const settings = options || {};
    const view = VIEWS[settings.view] ? settings.view : VIEW.START;
    returnFocusTo = document.activeElement;
    await waitForMethods(view, settings.message);
    if (settings.email) emailInput.value = settings.email;
    showView(view, settings.message);
    overlay.hidden = false;
    overlay.classList.add('open');
    // Focus once the panel is on its way in. Not on a phone: there it opens
    // as a sheet, and a keyboard rising during the slide would push the
    // sheet's top up with it. A tap on the box brings the keyboard, as in
    // Share.
    if (!isMobileView()) setTimeout(focusFirstField, FOCUS_DELAY_MS);
  }

  function closeAuthModal() {
    overlay.classList.remove('open');
    setTimeout(() => { if (!overlay.classList.contains('open')) overlay.hidden = true; }, readMotionMs(CLOSE_FADE_TOKEN));
    removeTurnstile();
    passwordInput.value = '';
    pendingSignup = null;
    linkToken = null;
    const signInButton = document.getElementById('sign-in-btn');
    const target = returnFocusTo && returnFocusTo.offsetParent !== null ? returnFocusTo : signInButton;
    returnFocusTo = null;
    if (target && target.offsetParent !== null) target.focus();
  }

  // Keeps Tab inside the panel while it is open.
  function trapFocus(event) {
    const focusable = Array.from(overlay.querySelectorAll('button, input, a[href]'))
      .filter(element => !element.disabled && element.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!overlay.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // ── Wiring ──

  const LINK_ACTIONS = Object.freeze({
    'edit-email': () => showView(VIEW.START),
    'back': () => showView(VIEW.START),
    'forgot': () => showView(VIEW.FORGOT),
    'sign-up-again': () => showView(VIEW.START),
    'new-reset-link': () => showView(VIEW.FORGOT),
    'resend': button => resendSignup(button),
  });

  // Moving between views keeps the address that was typed, so Forgot password
  // and Edit do not ask for it twice.
  linkButtons.forEach(button => {
    button.addEventListener('click', () => {
      const action = LINK_ACTIONS[button.dataset.authLink];
      if (!action) return;
      action(button);
      setTimeout(focusFirstField, FOCUS_DELAY_MS);
    });
  });

  form.addEventListener('submit', handleSubmit);
  document.getElementById('auth-google').addEventListener('click', startSignIn);
  document.getElementById('auth-apple').addEventListener('click', startAppleSignIn);
  document.getElementById('auth-close').addEventListener('click', closeAuthModal);
  document.getElementById('auth-open-mail').addEventListener('click', openMailApp);
  document.addEventListener('visibilitychange', checkConfirmedOnReturn);
  passwordToggle.addEventListener('click', () => {
    setPasswordVisible(passwordInput.type === 'password');
    passwordInput.focus();
  });
  overlay.addEventListener('click', event => {
    if (event.target === overlay) closeAuthModal();
  });
  // On the document, not the overlay: when a view hides the focused button,
  // focus falls to the body, and Escape still has to close the modal.
  document.addEventListener('keydown', event => {
    if (!overlay.classList.contains('open')) return;
    if (event.key === 'Escape') { event.preventDefault(); closeAuthModal(); }
    if (event.key === 'Tab') trapFocus(event);
  });

  window.openAuthModal = openAuthModal;
  window.closeAuthModal = closeAuthModal;
  window.loadAuthMethods = loadMethods;

  document.addEventListener('auth-checked', loadMethodsForVisitor);
  loadMethodsForVisitor();

  // An emailed link opens its view straight away. Nothing is sent until the
  // person enters their password, so a mail scanner fetching the link does
  // nothing.
  function isAuthLink(link) {
    return Boolean(link) && (link.kind === 'confirm' || link.kind === 'reset');
  }

  function openAuthLink(link) {
    if (!isAuthLink(link) || typeof link.token !== 'string') return;
    linkToken = link.token;
    linkInvite = link.kind === 'confirm' && INVITE_CODE_PATTERN.test(link.invite || '') ? link.invite : null;
    openAuthModal({ view: link.kind === 'reset' ? VIEW.RESET : VIEW.CONFIRM });
  }

  // Shared-page and stop links are left in window.authLink for sharing.js.
  if (isAuthLink(window.authLink)) {
    openAuthLink(window.authLink);
    window.authLink = null;
  }
  // A link opened in a tab that already shows the app only changes the
  // fragment, so the page does not load again.
  window.addEventListener('hashchange', () => {
    if (!window.takeAuthLink) return;
    const link = window.takeAuthLink();
    if (isAuthLink(link)) openAuthLink(link);
    else if (link && window.openShareLink) window.openShareLink(link);
  });
})();
