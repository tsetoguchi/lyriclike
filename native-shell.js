// What the iOS and Android apps need that the website does not. The pages are
// bundled and load from capacitor://localhost (iOS) or https://localhost
// (Android), so /api calls have to go to the real site and carry a Bearer
// token, Google sign-in has to run in the system browser, and the live socket
// needs a ticket. On the website this file does nothing.
(function defineNativeShell(root) {
  'use strict';

  const API_ORIGIN = 'https://lyriclike.com';
  const SOCKET_ORIGIN = 'wss://lyriclike.com';
  const API_PREFIX = '/api/';
  const AUTH_PREFIX = '/api/auth/';
  const SIGN_IN_PATH = '/api/auth/google/start';
  const EXCHANGE_PATH = '/api/auth/app-exchange';
  const LOGOUT_PATH = '/api/auth/logout';
  const ACCOUNT_PATH = '/api/account';
  const SESSION_CHECK_PATH = '/api/me';
  const TOKEN_KEY = 'session_token';
  const VERIFIER_KEY = 'google_sign_in_verifier';
  const CLIENT_HEADER = 'X-LyricLike-Client';
  const CLIENT_VALUE = 'app';
  const RETURN_URL_PREFIX = 'lyriclike://auth';
  const VERIFIER_BYTES = 32;
  const HTTP_UNAUTHORIZED = 401;
  const SIGN_IN_FAILED_EVENT = 'native-sign-in-failed';
  const APPLE_SIGN_IN_PATH = '/api/auth/apple';
  // The system's code for a person closing the Apple sheet.
  const APPLE_CANCELLED_CODE = '1001';
  const APPLE_SCOPES = 'email name';
  const LIVE_PATH_PATTERN = /^\/api\/lyrics\/([^/?]+)\/live\?/;
  // The only pages in the bundle. Any other page of the site (the guide, the
  // rhyme pages, the legal pages) lives on the real site and opens there.
  const APP_PAGE_PATHS = Object.freeze(['/', '/index.html']);
  const WEB_PROTOCOLS = Object.freeze(['http:', 'https:']);
  const UNKNOWN_PLATFORM = 'unknown';
  const SOCKET_CLOSED = 3;
  const ABNORMAL_CLOSE = 1006;
  const APP_STORE_PLATFORM = 'ios';
  const TRANSACTION_EVENT = 'transaction';
  // A share email's link adds the address it went to and whether that
  // address has an account yet (functions/open/[id].js reads them the same way).
  const MAX_EMAIL_LENGTH = 254;
  const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  // A friend's invite link (functions/invite/[code].js).
  const INVITE_PATH_PATTERN = /^\/invite\/([0-9a-f]{10})\/?$/;
  const INVITE_LINK_EVENT = 'invite-link';
  // Links like https://lyriclike.com/open/<page>?from=reminder open the app
  // (Universal Links, .well-known/apple-app-site-association). The page id
  // follows the same rule as sharing.js's PAGE_ID_PATTERN.
  const OPEN_PATH_PATTERN = /^\/open\/([A-Za-z0-9-]{1,64})\/?$/;
  const FROM_PATTERN = /^[a-z]{1,20}$/;
  // A friend's invite code (friend-invite.js), handed on to sign-in so the
  // account takes it as it is made.
  const INVITE_CODE_PATTERN = /^[0-9a-f]{10}$/;
  // iOS's Reduce Transparency, as the ReduceTransparency plugin reports it.
  const REDUCE_TRANSPARENCY_EVENT = 'reduceTransparencyChange';
  const REDUCE_TRANSPARENCY_CLASS = 'reduce-transparency';
  // A tap on the GlassBar plugin's bar, with the id of the button tapped.
  const GLASS_BAR_TAP_EVENT = 'glassBarTap';
  const GLASS_BAR_PLATFORM = 'ios';
  // A tap, a held press or a flick down on one of Apple's copies of the page's floating
  // buttons (glass-buttons.js), with the id of the button.
  const GLASS_BUTTON_TAP_EVENT = 'glassButtonTap';
  const GLASS_BUTTON_HOLD_EVENT = 'glassButtonHold';
  const GLASS_BUTTON_FLICK_EVENT = 'glassButtonFlick';

  function isSameSite(url, pageUrl) {
    return url.protocol === pageUrl.protocol && url.host === pageUrl.host;
  }

  // The real address for an /api call, or null for anything else.
  function toApiUrl(input, pageUrl) {
    const raw = typeof input === 'string' ? input : (input && (input.href || input.url));
    if (!raw) return null;
    const url = new URL(raw, pageUrl);
    if (!isSameSite(url, pageUrl) || !url.pathname.startsWith(API_PREFIX)) return null;
    return API_ORIGIN + url.pathname + url.search;
  }

  // Where a link should open in the system browser instead of in the app, or
  // null to let the app follow it.
  function externalTargetFor(href, pageUrl) {
    const url = new URL(href, pageUrl);
    if (isSameSite(url, pageUrl)) {
      const isAppPage = APP_PAGE_PATHS.includes(url.pathname);
      return isAppPage ? null : API_ORIGIN + url.pathname + url.search + url.hash;
    }
    return WEB_PROTOCOLS.includes(url.protocol) ? url.href : null;
  }

  function hexOf(bytes) {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function sha256Hex(text) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return hexOf(new Uint8Array(digest));
  }

  // Preferences survives the system clearing the webview's storage, which
  // localStorage does not. `ready` never rejects, so a failed read only means
  // the person signs in again.
  function createTokenStore(preferences) {
    let token = null;
    const ready = preferences.get({ key: TOKEN_KEY })
      .then(result => { token = result.value || null; })
      .catch(() => {});
    return {
      ready,
      get: () => token,
      set(value) {
        token = value;
        return preferences.set({ key: TOKEN_KEY, value });
      },
      clear() {
        token = null;
        return preferences.remove({ key: TOKEN_KEY });
      },
    };
  }

  function isSignOut(path, method) {
    return (path === LOGOUT_PATH && method === 'POST')
      || (path === ACCOUNT_PATH && method === 'DELETE');
  }

  // Keeps the token a sign-in answers with, and drops it when the session is
  // over, whether the person ended it or the server did. Only the account
  // check can say the session is gone: another route answering 401 may just
  // not understand the token yet (a server deployed in two parts), and
  // throwing the token away for that signs the person out for good.
  async function rememberSession(response, { path, method, hadToken }, tokenStore) {
    if (response.status === HTTP_UNAUTHORIZED && hadToken && path === SESSION_CHECK_PATH) {
      await tokenStore.clear();
      return;
    }
    if (!response.ok) return;
    if (isSignOut(path, method)) {
      await tokenStore.clear();
      return;
    }
    if (!path.startsWith(AUTH_PREFIX)) return;
    const body = await response.clone().json().catch(() => null);
    if (body && typeof body.token === 'string') await tokenStore.set(body.token);
  }

  function createApiFetch({ nativeFetch, tokenStore, pageUrl }) {
    return async function apiFetch(input, init) {
      const target = toApiUrl(input, pageUrl);
      if (!target) return nativeFetch(input, init);

      await tokenStore.ready;
      const token = tokenStore.get();
      const request = new Request(target, input instanceof Request ? input : init);
      request.headers.set(CLIENT_HEADER, CLIENT_VALUE);
      if (token && !request.headers.has('Authorization')) {
        request.headers.set('Authorization', `Bearer ${token}`);
      }
      const response = await nativeFetch(request);
      const details = { path: new URL(target).pathname, method: request.method, hadToken: Boolean(token) };
      await rememberSession(response, details, tokenStore);
      return response;
    };
  }

  function openLinksInSystemBrowser({ document, pageUrl, browser }) {
    document.addEventListener('click', event => {
      const anchor = event.target.closest ? event.target.closest('a[href]') : null;
      if (!anchor) return;
      const target = externalTargetFor(anchor.href, pageUrl);
      if (!target) return;
      event.preventDefault();
      browser.open({ url: target });
    });
  }

  function randomVerifier() {
    return hexOf(globalThis.crypto.getRandomValues(new Uint8Array(VERIFIER_BYTES)));
  }

  function failSignIn() {
    globalThis.document.dispatchEvent(new globalThis.CustomEvent(SIGN_IN_FAILED_EVENT));
  }

  function inviteOrNull(invite) {
    return typeof invite === 'string' && INVITE_CODE_PATTERN.test(invite) ? invite : null;
  }

  // The hash goes to the server now; the secret stays here until the app is
  // handed the code, so only this app can finish the sign-in it started.
  async function startGoogleSignIn({ preferences, browser, invite }) {
    const verifier = randomVerifier();
    await preferences.set({ key: VERIFIER_KEY, value: verifier });
    const challenge = await sha256Hex(verifier);
    const code = inviteOrNull(invite);
    const invitePart = code ? `&invite=${code}` : '';
    await browser.open({
      url: `${API_ORIGIN}${SIGN_IN_PATH}?client=app&challenge=${challenge}${invitePart}`,
    });
  }

  function exchangeRequestFor(code, verifier) {
    return {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, verifier }),
    };
  }

  // Returns true when the address was the sign-in coming back. apiFetch keeps
  // the token the exchange answers with.
  async function finishGoogleSignIn(url, { preferences, browser, apiFetch }) {
    if (!url.startsWith(RETURN_URL_PREFIX)) return false;
    const code = new URL(url).searchParams.get('code');
    const { value: verifier } = await preferences.get({ key: VERIFIER_KEY });
    await preferences.remove({ key: VERIFIER_KEY });
    await browser.close().catch(() => {});

    // A network failure must end like a refusal, not as an unhandled rejection.
    const response = code && verifier
      ? await apiFetch(EXCHANGE_PATH, exchangeRequestFor(code, verifier)).catch(() => null)
      : null;
    if (response && response.ok) {
      globalThis.location.reload();
      return true;
    }
    // auth.js, which loads after this file, words the notice.
    failSignIn();
    return true;
  }

  // The site's own link, parsed, or null for any other address.
  function siteUrl(url) {
    try {
      const parsed = new URL(url);
      return parsed.origin === API_ORIGIN ? parsed : null;
    } catch {
      return null;
    }
  }

  // The same fragment an emailed page link carries, so auth-link.js and
  // sharing.js open the page as they would on the website. Returns null for
  // any other link, including the sign-in return.
  function pageLinkHash(url) {
    const parsed = siteUrl(url);
    const match = parsed && OPEN_PATH_PATTERN.exec(parsed.pathname);
    if (!match) return null;
    const { searchParams } = parsed;
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const isAddress = Boolean(to) && to.length <= MAX_EMAIL_LENGTH && EMAIL_SHAPE.test(to);
    return `#shared=${match[1]}`
      + (from && FROM_PATTERN.test(from) ? `&from=${from}` : '')
      + (searchParams.get('signup') === '1' ? '&signup=1' : '')
      + (isAddress ? `&to=${encodeURIComponent(to)}` : '');
  }

  // The code in a friend's invite link, or null for any other link.
  function inviteLinkCode(url) {
    const parsed = siteUrl(url);
    const match = parsed && INVITE_PATH_PATTERN.exec(parsed.pathname);
    return match ? match[1] : null;
  }

  // Puts the code where the website's invite link has it, ?invite=, and says
  // so. friend-invite.js keeps it and opens sign-up: as it loads when the
  // link started the app, or on the event when the app was already open.
  function openInviteLink(url) {
    const code = inviteLinkCode(url);
    if (!code) return false;
    const { pathname, hash } = globalThis.location;
    globalThis.history.replaceState(globalThis.history.state, '', `${pathname}?invite=${code}${hash}`);
    globalThis.document.dispatchEvent(new globalThis.CustomEvent(INVITE_LINK_EVENT));
    return true;
  }

  // Setting the fragment works whether the app was already open (auth-forms.js
  // hears the hashchange) or was just started by the link (auth-link.js reads
  // it when it loads, after this file).
  function openPageLink(url) {
    const hash = pageLinkHash(url);
    if (!hash) return false;
    globalThis.location.hash = hash;
    return true;
  }

  // Asks the system for Apple's identity token. The nonce is made here: Apple
  // gets its hash, the server gets the original, and a token made for another
  // sign-in will not match. Returns the sheet's fields, or null if the person
  // closed it or it failed (a failure says so through the sign-in event).
  async function askApple(appleSignIn, rawNonce) {
    try {
      const result = await appleSignIn.authorize({
        scopes: APPLE_SCOPES, nonce: await sha256Hex(rawNonce),
      });
      return result.response;
    } catch (error) {
      if (!error || String(error.code) !== APPLE_CANCELLED_CODE) failSignIn();
      return null;
    }
  }

  function appleSignInRequest(fields, rawNonce, invite) {
    const { identityToken, authorizationCode, givenName, familyName } = fields;
    const code = inviteOrNull(invite);
    return {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identityToken, authorizationCode, nonce: rawNonce, givenName, familyName,
        ...(code ? { invite: code } : {}),
      }),
    };
  }

  // apiFetch keeps the session token the server answers with, so the page only
  // has to start again signed in.
  async function startAppleSignIn({ appleSignIn, apiFetch, invite }) {
    const rawNonce = randomVerifier();
    const fields = await askApple(appleSignIn, rawNonce);
    if (!fields) return;
    // A network failure must end like a refusal, not as an unhandled rejection.
    const response = await apiFetch(APPLE_SIGN_IN_PATH, appleSignInRequest(fields, rawNonce, invite))
      .catch(() => null);
    if (response && response.ok) globalThis.location.reload();
    else failSignIn();
  }

  function openLiveSocket(path, { apiFetch, WebSocketImpl, TicketSocket }) {
    const match = LIVE_PATH_PATTERN.exec(path);
    return new TicketSocket({
      async getUrl() {
        const response = await apiFetch(`/api/lyrics/${match[1]}/live-ticket`, { method: 'POST' });
        if (!response.ok) throw new Error('No live ticket.');
        const { ticket } = await response.json();
        return `${SOCKET_ORIGIN}${path}&ticket=${encodeURIComponent(ticket)}`;
      },
      openWebSocket: url => new WebSocketImpl(url),
    });
  }

  // Stops the plugin's listener once it exists. Capacitor hands the handle back
  // later, but the page wants its unsubscribe at once.
  function listenForTransactions(plugin, callback) {
    const handle = plugin.addListener(TRANSACTION_EVENT, callback);
    return () => {
      Promise.resolve(handle).then(listener => listener.remove()).catch(() => {});
    };
  }

  // The App Store calls for the page, or null where there is no App Store to
  // ask: the website, Android, and an iOS build without the plugin.
  function makeAppStore(plugin, platform) {
    if (!plugin || platform !== APP_STORE_PLATFORM) return null;
    return {
      listItems: ids => plugin.listItems({ ids }),
      buy: (id, accountToken) => plugin.buy({ id, accountToken }),
      ownedItems: () => plugin.ownedItems(),
      restore: () => plugin.restore(),
      manage: () => plugin.manage(),
      finish: transactionId => plugin.finish({ transactionId }),
      onTransaction: callback => listenForTransactions(plugin, callback),
      requestReview: () => plugin.requestReview(),
      writeReview: appId => plugin.writeReview({ appId }),
      adToken: () => plugin.adToken(),
    };
  }

  // Apple's own toolbar standing in for the phone bar (glass-bar.js decides
  // when it shows), or null where there is none: the website, Android, and
  // an iOS build without the plugin. A failed check reads as unavailable, so
  // the page keeps its own bar.
  function makeGlassBar(plugin, platform) {
    if (!plugin || platform !== GLASS_BAR_PLATFORM) return null;
    return {
      available: () => Promise.resolve()
        .then(() => plugin.available())
        .then((answer) => Boolean(answer && answer.available), () => false),
      show: (state) => plugin.show(state),
      update: (state) => plugin.update(state).then(() => {}),
      hide: () => plugin.hide().then(() => {}),
      onTap: (handler) => {
        Promise.resolve()
          .then(() => plugin.addListener(GLASS_BAR_TAP_EVENT, (event) => handler(event && event.id)))
          .catch(() => {});
      },
    };
  }

  // Apple's glass copies of the page's floating buttons, from the same
  // plugin (glass-buttons.js decides what they show), or null where there
  // are none. A failed check reads as unavailable, so the page keeps its own.
  function makeGlassButtons(plugin, platform) {
    if (!plugin || platform !== GLASS_BAR_PLATFORM) return null;
    const listen = (name, handler) => {
      Promise.resolve()
        .then(() => plugin.addListener(name, handler))
        .catch(() => {});
    };
    return {
      available: () => Promise.resolve()
        .then(() => plugin.available())
        .then((answer) => Boolean(answer && answer.available), () => false),
      set: (state) => plugin.setButtons(state).then(() => {}),
      clear: () => plugin.clearButtons().then(() => {}),
      onTap: (handler) => listen(GLASS_BUTTON_TAP_EVENT, (event) => handler(event && event.id)),
      onHold: (handler) => listen(GLASS_BUTTON_HOLD_EVENT, (event) => handler(event && event.id, event && event.phase)),
      onFlick: (handler) => listen(GLASS_BUTTON_FLICK_EVENT, (event) => handler(event && event.id)),
    };
  }

  // WebKit has no media query for Reduce Transparency, so the app asks iOS
  // and marks the page; tokens.css turns the glass solid under the mark. It
  // follows the switch while the app is open. A build without the plugin
  // keeps the glass. It listens before it asks, so a switch flipped during
  // launch can't fall between the two; a change heard first outranks the
  // answer to the ask, which may have been read before it.
  function followReduceTransparency(plugin, rootElement) {
    if (!plugin) return;
    let heardChange = false;
    const mark = (state) => {
      rootElement.classList.toggle(REDUCE_TRANSPARENCY_CLASS, Boolean(state && state.reduceTransparency));
    };
    Promise.resolve()
      .then(() => plugin.addListener(REDUCE_TRANSPARENCY_EVENT, (state) => {
        heardChange = true;
        mark(state);
      }))
      .catch(() => {})
      .then(() => plugin.reduceTransparency())
      .then((state) => {
        if (!heardChange) mark(state);
      })
      .catch(() => {});
  }

  function isNativeApp() {
    const { Capacitor } = globalThis;
    return Boolean(Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
  }

  function install() {
    const { Preferences: preferences, Browser: browser, App: app } = globalThis.Capacitor.Plugins;
    const pageUrl = new URL(globalThis.location.href);
    const tokenStore = createTokenStore(preferences);
    const apiFetch = createApiFetch({
      nativeFetch: globalThis.fetch.bind(globalThis), tokenStore, pageUrl,
    });
    const context = {
      preferences, browser, apiFetch, WebSocketImpl: globalThis.WebSocket,
      TicketSocket: root.NativeSocket.TicketSocket,
      appleSignIn: globalThis.Capacitor.Plugins.AppleSignIn,
    };

    globalThis.fetch = apiFetch;
    openLinksInSystemBrowser({ document: globalThis.document, pageUrl, browser });
    app.addListener('appUrlOpen', event => finishGoogleSignIn(event.url, context));
    app.addListener('appUrlOpen', event => openPageLink(event.url));
    app.addListener('appUrlOpen', event => openInviteLink(event.url));
    followReduceTransparency(globalThis.Capacitor.Plugins.ReduceTransparency, globalThis.document.documentElement);
    const platform = globalThis.Capacitor.getPlatform();
    root.NativeShell = {
      isNative: true,
      platform,
      siteOrigin: API_ORIGIN,
      startGoogleSignIn: ({ invite } = {}) => startGoogleSignIn({ ...context, invite }),
      startAppleSignIn: ({ invite } = {}) => startAppleSignIn({ ...context, invite }),
      openLiveSocket: path => openLiveSocket(path, context),
      appStore: makeAppStore(globalThis.Capacitor.Plugins.AppStore, platform),
      glassBar: makeGlassBar(globalThis.Capacitor.Plugins.GlassBar, platform),
      glassButtons: makeGlassButtons(globalThis.Capacitor.Plugins.GlassBar, platform),
      // Read from the phone before the launch logo lifts. The webview's own
      // storage can be cleared by the system, so this is the one sign that a
      // person who looks new has been here and signed in (quiet-start.js).
      hasSavedSession: tokenStore.ready.then(() => Boolean(tokenStore.get())),
    };
  }

  // Runs before the shell exists, so it must never throw.
  function detectPlatform() {
    try {
      return globalThis.Capacitor.getPlatform() || UNKNOWN_PLATFORM;
    } catch (error) {
      return UNKNOWN_PLATFORM;
    }
  }

  // Stands in for the live socket when setup broke, so the editor goes
  // offline the usual way instead of throwing.
  function closedSocket() {
    const socket = { readyState: SOCKET_CLOSED, send() {}, close() {} };
    globalThis.setTimeout(() => {
      if (socket.onclose) socket.onclose({ code: ABNORMAL_CLOSE });
    }, 0);
    return socket;
  }

  // Set before setup so that, if setup breaks, the page still knows it is the
  // app. Without it, scripts read a missing shell as the website.
  function setupShell() {
    return {
      isNative: true,
      platform: detectPlatform(),
      siteOrigin: API_ORIGIN,
      startGoogleSignIn: async () => failSignIn(),
      startAppleSignIn: async () => failSignIn(),
      openLiveSocket: () => closedSocket(),
      appStore: null,
      glassBar: null,
      glassButtons: null,
    };
  }

  function installOrKeepSetupShell() {
    root.NativeShell = setupShell();
    try {
      install();
    } catch (error) {
      // A partial setup may already have swapped in fetch and the link handler.
      // That is fine: API calls still carry the token and sign-in fails closed.
      globalThis.console.error('The app shell did not finish setting up:', error);
    }
  }

  const NativeShell = {
    API_ORIGIN, toApiUrl, externalTargetFor, createTokenStore, createApiFetch, rememberSession,
    startGoogleSignIn, finishGoogleSignIn, startAppleSignIn, openLiveSocket, pageLinkHash,
    inviteLinkCode, openInviteLink,
    followReduceTransparency, makeGlassBar, makeGlassButtons,
  };
  if (typeof module === 'object' && module.exports) {
    module.exports = NativeShell;
    return;
  }
  if (isNativeApp()) installOrKeepSetupShell();
  else {
    root.NativeShell = {
      isNative: false, platform: 'web', siteOrigin: globalThis.location.origin,
      appStore: null, glassBar: null, glassButtons: null,
    };
  }
})(this);
