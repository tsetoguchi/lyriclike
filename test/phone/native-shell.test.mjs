// native-shell.js and native-socket.js: what the mobile apps add on top of the
// bundled pages. Plugins and the network are stood in for; nothing here needs
// a device.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const shell = require('../../native-shell.js');
const { TicketSocket } = require('../../native-socket.js');

const IOS_PAGE = new URL('capacitor://localhost/index.html');
const ANDROID_PAGE = new URL('https://localhost/index.html');
const API_ORIGIN = 'https://lyriclike.com';
const TOKEN_KEY = 'session_token';
const VERIFIER_KEY = 'google_sign_in_verifier';
const HEX_64 = /^[0-9a-f]{64}$/;
const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;
const ABNORMAL_CLOSE = 1006;

function fakePreferences(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    get: async ({ key }) => ({ value: values.has(key) ? values.get(key) : null }),
    set: async ({ key, value }) => { values.set(key, value); },
    remove: async ({ key }) => { values.delete(key); },
  };
}

function fakeNetwork(answer = () => Response.json({})) {
  const calls = [];
  const nativeFetch = async request => {
    calls.push(request);
    return answer(request);
  };
  return { calls, nativeFetch };
}

async function makeApi({ page = IOS_PAGE, stored = {}, answer } = {}) {
  const preferences = fakePreferences(stored);
  const tokenStore = shell.createTokenStore(preferences);
  const network = fakeNetwork(answer);
  const apiFetch = shell.createApiFetch({ nativeFetch: network.nativeFetch, tokenStore, pageUrl: page });
  await tokenStore.ready;
  return { preferences, tokenStore, network, apiFetch };
}

describe('toApiUrl', () => {
  for (const page of [IOS_PAGE, ANDROID_PAGE]) {
    it(`sends an /api path to the real site from ${page.protocol}`, () => {
      assert.equal(shell.toApiUrl('/api/me', page), `${API_ORIGIN}/api/me`);
      assert.equal(shell.toApiUrl('/api/lyrics?x=1', page), `${API_ORIGIN}/api/lyrics?x=1`);
      assert.equal(shell.toApiUrl(new URL('/api/me', page), page), `${API_ORIGIN}/api/me`);
    });
  }

  it('leaves bundled files and other sites alone', () => {
    assert.equal(shell.toApiUrl('/cmudict.json?v=1', IOS_PAGE), null);
    assert.equal(shell.toApiUrl('https://example.com/api/me', IOS_PAGE), null);
    assert.equal(shell.toApiUrl('', IOS_PAGE), null);
  });
});

describe('externalTargetFor', () => {
  for (const page of [IOS_PAGE, ANDROID_PAGE]) {
    it(`opens pages that are not in the app on the real site from ${page.protocol}`, () => {
      assert.equal(shell.externalTargetFor('/guide/', page), `${API_ORIGIN}/guide/`);
      assert.equal(shell.externalTargetFor('/rhymes/love/?a=1#b', page), `${API_ORIGIN}/rhymes/love/?a=1#b`);
      assert.equal(shell.externalTargetFor('/privacy/', page), `${API_ORIGIN}/privacy/`);
      assert.equal(shell.externalTargetFor('/terms/', page), `${API_ORIGIN}/terms/`);
      assert.equal(shell.externalTargetFor('/anything-else', page), `${API_ORIGIN}/anything-else`);
    });

    it(`keeps the app's own pages inside the app from ${page.protocol}`, () => {
      assert.equal(shell.externalTargetFor('/', page), null);
      assert.equal(shell.externalTargetFor('/index.html#shared=1', page), null);
    });
  }

  it('sends links to other sites to the system browser, but not mail or phone links', () => {
    assert.equal(shell.externalTargetFor('https://example.com/a', IOS_PAGE), 'https://example.com/a');
    assert.equal(shell.externalTargetFor('mailto:a@b.co', IOS_PAGE), null);
    assert.equal(shell.externalTargetFor('tel:+15551234', IOS_PAGE), null);
  });
});

describe('token store', () => {
  it('loads a saved token, and saves and clears it', async () => {
    const preferences = fakePreferences({ [TOKEN_KEY]: 'saved' });
    const store = shell.createTokenStore(preferences);
    await store.ready;
    assert.equal(store.get(), 'saved');
    await store.set('new');
    assert.equal(preferences.values.get(TOKEN_KEY), 'new');
    await store.clear();
    assert.equal(store.get(), null);
    assert.equal(preferences.values.has(TOKEN_KEY), false);
  });

  it('still becomes ready when storage fails', async () => {
    const broken = { get: async () => { throw new Error('no storage'); } };
    const store = shell.createTokenStore(broken);
    await store.ready;
    assert.equal(store.get(), null);
  });
});

describe('the fetch wrapper', () => {
  it('moves an /api call to the real site with the Bearer token and the app marker', async () => {
    const { apiFetch, network } = await makeApi({ stored: { [TOKEN_KEY]: 'tok' } });
    await apiFetch('/api/me');
    const [request] = network.calls;
    assert.equal(request.url, `${API_ORIGIN}/api/me`);
    assert.equal(request.headers.get('Authorization'), 'Bearer tok');
    assert.equal(request.headers.get('X-LyricLike-Client'), 'app');
  });

  it('keeps the method, body and headers the page asked for', async () => {
    const { apiFetch, network } = await makeApi({ stored: { [TOKEN_KEY]: 'tok' } });
    await apiFetch('/api/lyrics/x', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}',
    });
    const [request] = network.calls;
    assert.equal(request.method, 'PUT');
    assert.equal(request.headers.get('Content-Type'), 'application/json');
    assert.equal(await request.text(), '{"a":1}');
  });

  it('sends no Authorization header before sign-in', async () => {
    const { apiFetch, network } = await makeApi();
    await apiFetch('/api/me');
    assert.equal(network.calls[0].headers.get('Authorization'), null);
  });

  it('passes anything else through untouched', async () => {
    const { apiFetch, network } = await makeApi();
    await apiFetch('/cmudict.json');
    assert.equal(network.calls[0], '/cmudict.json');
  });

  it('keeps the token a sign-in answers with', async () => {
    const { apiFetch, preferences } = await makeApi({
      answer: () => Response.json({ user: {}, token: 'fresh' }),
    });
    await apiFetch('/api/auth/login', { method: 'POST', body: '{}' });
    assert.equal(preferences.values.get(TOKEN_KEY), 'fresh');
  });

  it('hands the page the same body it would have had', async () => {
    const { apiFetch } = await makeApi({ answer: () => Response.json({ user: 1, token: 'fresh' }) });
    const response = await apiFetch('/api/auth/login', { method: 'POST', body: '{}' });
    assert.deepEqual(await response.json(), { user: 1, token: 'fresh' });
  });

  it('drops the token on sign-out and on account deletion', async () => {
    for (const [path, method] of [['/api/auth/logout', 'POST'], ['/api/account', 'DELETE']]) {
      const { apiFetch, preferences } = await makeApi({
        stored: { [TOKEN_KEY]: 'tok' }, answer: () => new Response(null, { status: 200 }),
      });
      await apiFetch(path, { method });
      assert.equal(preferences.values.has(TOKEN_KEY), false, path);
    }
  });

  it('drops the token when the server says the session is gone', async () => {
    const { apiFetch, preferences } = await makeApi({
      stored: { [TOKEN_KEY]: 'tok' }, answer: () => new Response(null, { status: 401 }),
    });
    await apiFetch('/api/me');
    assert.equal(preferences.values.has(TOKEN_KEY), false);
  });

  it('keeps the token when another route answers 401', async () => {
    for (const path of ['/api/invites/mine', '/api/define/word', '/api/lyrics']) {
      const { apiFetch, preferences } = await makeApi({
        stored: { [TOKEN_KEY]: 'tok' }, answer: () => new Response(null, { status: 401 }),
      });
      await apiFetch(path);
      assert.equal(preferences.values.get(TOKEN_KEY), 'tok', path);
    }
  });

  it('keeps the token when a sign-in attempt is refused', async () => {
    const { apiFetch, preferences } = await makeApi({
      stored: { [TOKEN_KEY]: 'tok' }, answer: () => new Response(null, { status: 401 }),
    });
    await apiFetch('/api/auth/login', { method: 'POST', body: '{}' });
    assert.equal(preferences.values.get(TOKEN_KEY), 'tok');
  });
});

describe('Google sign-in', () => {
  const originalLocation = globalThis.location;
  const originalDocument = globalThis.document;
  let reloads;
  let failures;
  let browser;

  beforeEach(() => {
    reloads = 0;
    failures = 0;
    browser = {
      opened: [],
      closed: 0,
      open: async options => { browser.opened.push(options.url); },
      close: async () => { browser.closed += 1; },
    };
    Object.defineProperty(globalThis, 'location', {
      value: { reload: () => { reloads += 1; } }, configurable: true,
    });
    globalThis.document = { dispatchEvent: event => { if (event.type === 'native-sign-in-failed') failures += 1; } };
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'location', { value: originalLocation, configurable: true });
    globalThis.document = originalDocument;
  });

  async function begin(api) {
    await shell.startGoogleSignIn({ preferences: api.preferences, browser });
    const verifier = api.preferences.values.get(VERIFIER_KEY);
    return { verifier, url: new URL(browser.opened[0]) };
  }

  it('opens the system browser with the hash of a secret it keeps', async () => {
    const api = await makeApi();
    const { verifier, url } = await begin(api);
    const expected = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
      .toString('hex');
    assert.equal(url.origin + url.pathname, `${API_ORIGIN}/api/auth/google/start`);
    assert.equal(url.searchParams.get('client'), 'app');
    assert.equal(url.searchParams.get('challenge'), expected);
    assert.match(verifier, HEX_64);
    assert.notEqual(url.searchParams.get('challenge'), verifier);
  });

  it('hands a friend invite on to the server, and drops one that is badly shaped', async () => {
    const api = await makeApi();
    await shell.startGoogleSignIn({ preferences: api.preferences, browser, invite: 'abcdef0123' });
    await shell.startGoogleSignIn({ preferences: api.preferences, browser, invite: 'x&client=web' });
    assert.equal(new URL(browser.opened[0]).searchParams.get('invite'), 'abcdef0123');
    assert.equal(new URL(browser.opened[1]).searchParams.has('invite'), false);
    assert.equal(new URL(browser.opened[1]).searchParams.get('client'), 'app');
  });

  it('ignores addresses that are not the sign-in coming back', async () => {
    const api = await makeApi();
    const context = { ...api, browser };
    assert.equal(await shell.finishGoogleSignIn('lyriclike://other', context), false);
    assert.equal(await shell.finishGoogleSignIn('https://example.com/', context), false);
    assert.equal(reloads, 0);
  });

  it('trades the code and the secret for a token, then reloads signed in', async () => {
    const api = await makeApi({ answer: () => Response.json({ user: {}, token: 'fresh' }) });
    const { verifier } = await begin(api);
    const handled = await shell.finishGoogleSignIn('lyriclike://auth?code=abc', { ...api, browser });

    assert.equal(handled, true);
    const [request] = api.network.calls;
    assert.equal(request.url, `${API_ORIGIN}/api/auth/app-exchange`);
    assert.deepEqual(await request.json(), { code: 'abc', verifier });
    assert.equal(api.preferences.values.get(TOKEN_KEY), 'fresh');
    assert.equal(api.preferences.values.has(VERIFIER_KEY), false);
    assert.equal(browser.closed, 1);
    assert.equal(reloads, 1);
  });

  it('tells the person when the exchange is refused', async () => {
    const api = await makeApi({ answer: () => new Response(null, { status: 401 }) });
    await begin(api);
    await shell.finishGoogleSignIn('lyriclike://auth?code=abc', { ...api, browser });
    assert.equal(reloads, 0);
    assert.equal(failures, 1);
    assert.equal(api.preferences.values.has(TOKEN_KEY), false);
  });

  it('tells the person when the exchange cannot reach the server', async () => {
    const api = await makeApi({ answer: () => { throw new TypeError('offline'); } });
    await begin(api);
    await shell.finishGoogleSignIn('lyriclike://auth?code=abc', { ...api, browser });
    assert.equal(reloads, 0);
    assert.equal(failures, 1);
  });

  it('tells the person when it has no secret to answer with', async () => {
    const api = await makeApi();
    await shell.finishGoogleSignIn('lyriclike://auth?code=abc', { ...api, browser });
    assert.equal(api.network.calls.length, 0);
    assert.equal(failures, 1);
  });
});

describe('Apple sign-in', () => {
  const originalLocation = globalThis.location;
  const originalDocument = globalThis.document;
  const SHEET = {
    response: {
      user: 'apple-user', email: null, givenName: 'Ann', familyName: 'Lee',
      identityToken: 'identity.token.here', authorizationCode: 'one-time-code',
    },
  };
  let reloads;
  let failures;
  let authorizeCalls;

  beforeEach(() => {
    reloads = 0;
    failures = 0;
    authorizeCalls = [];
    Object.defineProperty(globalThis, 'location', {
      value: { reload: () => { reloads += 1; } }, configurable: true,
    });
    globalThis.document = {
      dispatchEvent: event => { if (event.type === 'native-sign-in-failed') failures += 1; },
    };
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'location', { value: originalLocation, configurable: true });
    globalThis.document = originalDocument;
  });

  function fakeSheet(answer) {
    return {
      authorize: async options => {
        authorizeCalls.push(options);
        if (answer instanceof Error) throw answer;
        return answer;
      },
    };
  }

  async function sha256(text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Buffer.from(digest).toString('hex');
  }

  it('asks Apple for the hash of a nonce, and tells the server the nonce itself', async () => {
    const api = await makeApi({ answer: () => Response.json({ user: {}, token: 'fresh' }) });
    await shell.startAppleSignIn({ appleSignIn: fakeSheet(SHEET), apiFetch: api.apiFetch });

    const [options] = authorizeCalls;
    assert.equal(options.scopes, 'email name');
    const [request] = api.network.calls;
    const body = await request.json();
    assert.match(body.nonce, HEX_64);
    assert.equal(options.nonce, await sha256(body.nonce));
    assert.notEqual(options.nonce, body.nonce);
  });

  it('sends the token, the code and the name to the server, and keeps the session', async () => {
    const api = await makeApi({ answer: () => Response.json({ user: {}, token: 'fresh' }) });
    await shell.startAppleSignIn({ appleSignIn: fakeSheet(SHEET), apiFetch: api.apiFetch });

    const [request] = api.network.calls;
    assert.equal(request.url, `${API_ORIGIN}/api/auth/apple`);
    assert.equal(request.method, 'POST');
    const body = await request.json();
    assert.equal(body.identityToken, 'identity.token.here');
    assert.equal(body.authorizationCode, 'one-time-code');
    assert.equal(body.givenName, 'Ann');
    assert.equal(body.familyName, 'Lee');
    assert.equal(api.preferences.values.get(TOKEN_KEY), 'fresh');
    assert.equal(reloads, 1);
    assert.equal(failures, 0);
  });

  it('sends a friend invite with the sign-in, and no invite field without one', async () => {
    const api = await makeApi({ answer: () => Response.json({ user: {}, token: 'fresh' }) });
    await shell.startAppleSignIn({ appleSignIn: fakeSheet(SHEET), apiFetch: api.apiFetch, invite: 'abcdef0123' });
    await shell.startAppleSignIn({ appleSignIn: fakeSheet(SHEET), apiFetch: api.apiFetch, invite: 'nope' });
    const [withCode, badCode] = api.network.calls;
    assert.equal((await withCode.json()).invite, 'abcdef0123');
    assert.equal('invite' in await badCode.json(), false);
  });

  it('uses a new nonce each time', async () => {
    const api = await makeApi({ answer: () => Response.json({ user: {}, token: 'fresh' }) });
    const context = { appleSignIn: fakeSheet(SHEET), apiFetch: api.apiFetch };
    await shell.startAppleSignIn(context);
    await shell.startAppleSignIn(context);
    const [first, second] = await Promise.all(api.network.calls.map(call => call.json()));
    assert.notEqual(first.nonce, second.nonce);
  });

  it('says nothing and sends nothing when the person closes the sheet', async () => {
    const api = await makeApi();
    const closed = Object.assign(new Error('The operation could not be completed.'), { code: '1001' });
    await shell.startAppleSignIn({ appleSignIn: fakeSheet(closed), apiFetch: api.apiFetch });

    assert.equal(api.network.calls.length, 0);
    assert.equal(failures, 0);
    assert.equal(reloads, 0);
  });

  it('says so when the sheet fails for any other reason', async () => {
    const api = await makeApi();
    const broken = Object.assign(new Error('Sign in with Apple is not set up.'), { code: '1000' });
    await shell.startAppleSignIn({ appleSignIn: fakeSheet(broken), apiFetch: api.apiFetch });

    assert.equal(api.network.calls.length, 0);
    assert.equal(failures, 1);
  });

  // With no connection the sheet still closed, and nothing else happened.
  it('says so when the server cannot be reached', async () => {
    const apiFetch = async () => { throw new TypeError('Load failed'); };
    await shell.startAppleSignIn({ appleSignIn: fakeSheet(SHEET), apiFetch });

    assert.equal(failures, 1);
    assert.equal(reloads, 0);
  });

  it('says so, and keeps no session, when the server turns the sign-in away', async () => {
    const api = await makeApi({ answer: () => new Response(null, { status: 401 }) });
    await shell.startAppleSignIn({ appleSignIn: fakeSheet(SHEET), apiFetch: api.apiFetch });

    assert.equal(failures, 1);
    assert.equal(reloads, 0);
    assert.equal(api.preferences.values.has(TOKEN_KEY), false);
  });
});

describe('TicketSocket', () => {
  class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = CONNECTING;
      this.sent = [];
      this.closedWith = null;
    }

    send(data) { this.sent.push(data); }
    close(code) { this.closedWith = code; this.readyState = CLOSED; }
  }

  function make(getUrl) {
    const opened = [];
    const socket = new TicketSocket({
      getUrl,
      openWebSocket: url => {
        const real = new FakeWebSocket(url);
        opened.push(real);
        return real;
      },
    });
    return { socket, opened };
  }

  const tick = () => new Promise(resolve => setTimeout(resolve, 0));

  it('reads as connecting until the address is ready, then follows the real socket', async () => {
    const { socket, opened } = make(async () => 'wss://x/live?ticket=t');
    assert.equal(socket.readyState, CONNECTING);
    await tick();
    assert.equal(opened[0].url, 'wss://x/live?ticket=t');
    opened[0].readyState = OPEN;
    assert.equal(socket.readyState, OPEN);
  });

  it('passes binaryType, handlers and sends through to the real socket', async () => {
    const { socket, opened } = make(async () => 'wss://x');
    const events = [];
    socket.binaryType = 'arraybuffer';
    socket.onopen = event => events.push(['open', event]);
    socket.onmessage = event => events.push(['message', event.data]);
    socket.onclose = event => events.push(['close', event.code]);
    await tick();

    const [real] = opened;
    assert.equal(real.binaryType, 'arraybuffer');
    real.onopen('o');
    real.onmessage({ data: 'hi' });
    real.onclose({ code: 1000 });
    socket.send('out');
    assert.deepEqual(events, [['open', 'o'], ['message', 'hi'], ['close', 1000]]);
    assert.deepEqual(real.sent, ['out']);
  });

  it('refuses to send before it is open', () => {
    const { socket } = make(() => new Promise(() => {}));
    assert.throws(() => socket.send('x'));
  });

  it('never opens a real socket if it was closed first', async () => {
    const { socket, opened } = make(async () => 'wss://x');
    socket.close(1000);
    await tick();
    assert.equal(opened.length, 0);
    assert.equal(socket.readyState, CLOSED);
  });

  it('closes the real socket with the code it was given', async () => {
    const { socket, opened } = make(async () => 'wss://x');
    await tick();
    socket.close(1000);
    assert.equal(opened[0].closedWith, 1000);
  });

  it('reports an abnormal close when the ticket cannot be had', async () => {
    const { socket, opened } = make(async () => { throw new Error('no ticket'); });
    const codes = [];
    socket.onclose = event => codes.push(event.code);
    await tick();
    assert.deepEqual(codes, [ABNORMAL_CLOSE]);
    assert.equal(socket.readyState, CLOSED);
    assert.equal(opened.length, 0);
  });
});

describe('openLiveSocket', () => {
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));

  it('asks for a ticket for that page and opens the real socket with it', async () => {
    const api = await makeApi({
      stored: { [TOKEN_KEY]: 'tok' }, answer: () => Response.json({ ticket: 'a b' }),
    });
    const urls = [];
    class FakeWebSocket { constructor(url) { urls.push(url); } }
    shell.openLiveSocket('/api/lyrics/p%201/live?protocol=1&epoch=e', {
      apiFetch: api.apiFetch, WebSocketImpl: FakeWebSocket, TicketSocket,
    });
    await tick();

    const [request] = api.network.calls;
    assert.equal(request.url, `${API_ORIGIN}/api/lyrics/p%201/live-ticket`);
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.get('Authorization'), 'Bearer tok');
    assert.deepEqual(urls, ['wss://lyriclike.com/api/lyrics/p%201/live?protocol=1&epoch=e&ticket=a%20b']);
  });

  it('closes abnormally when the ticket is refused', async () => {
    const api = await makeApi({ answer: () => new Response(null, { status: 401 }) });
    const socket = shell.openLiveSocket('/api/lyrics/p/live?protocol=1', {
      apiFetch: api.apiFetch, WebSocketImpl: class {}, TicketSocket,
    });
    const codes = [];
    socket.onclose = event => codes.push(event.code);
    await tick();
    assert.deepEqual(codes, [ABNORMAL_CLOSE]);
  });
});

// The file run the way a page runs it, so the shell it leaves on the page can
// be checked: the website's, the app's, and the app's when setup breaks.
describe('the shell a page is given', () => {
  const SHELL_URL = new URL('../../native-shell.js', import.meta.url);
  const SHELL_SOURCE = readFileSync(SHELL_URL, 'utf8');
  const SIGN_IN_FAILED = 'native-sign-in-failed';
  const WEB_ORIGIN = 'https://lyriclike.com';

  function fakeDocument() {
    const events = [];
    return {
      events,
      addEventListener: () => {},
      dispatchEvent: event => { events.push(event.type); },
    };
  }

  function fakeCapacitor(platform, plugins) {
    return {
      isNativePlatform: () => true, getPlatform: () => platform, Plugins: plugins,
    };
  }

  function allPlugins() {
    return {
      Preferences: fakePreferences(), Browser: { open: async () => {} },
      App: { addListener: () => {} }, AppleSignIn: {},
    };
  }

  function runPage({ href, Capacitor }) {
    const errors = [];
    const page = {
      URL, CustomEvent: class { constructor(type) { this.type = type; } },
      location: new URL(href), document: fakeDocument(), Capacitor,
      fetch: async () => Response.json({}), WebSocket: class {},
      NativeSocket: { TicketSocket },
      console: { error: (...args) => errors.push(args) },
      setTimeout, crypto: globalThis.crypto,
    };
    vm.runInNewContext(SHELL_SOURCE, page);
    return { page, errors };
  }

  it('says it is the website when there is no app', () => {
    const { page } = runPage({ href: `${WEB_ORIGIN}/` });
    assert.equal(page.NativeShell.isNative, false);
    assert.equal(page.NativeShell.platform, 'web');
    assert.equal(page.NativeShell.siteOrigin, WEB_ORIGIN);
  });

  it('gives the app the full shell when setup works', () => {
    const { page, errors } = runPage({
      href: IOS_PAGE.href, Capacitor: fakeCapacitor('ios', allPlugins()),
    });
    assert.equal(page.NativeShell.isNative, true);
    assert.equal(page.NativeShell.platform, 'ios');
    assert.equal(page.NativeShell.siteOrigin, API_ORIGIN);
    assert.equal(typeof page.NativeShell.openLiveSocket, 'function');
    assert.deepEqual(errors, []);
  });

  it('says whether a sign-in is saved on the phone', async () => {
    const signedIn = allPlugins();
    signedIn.Preferences = fakePreferences({ [TOKEN_KEY]: 'saved' });
    const withToken = runPage({ href: IOS_PAGE.href, Capacitor: fakeCapacitor('ios', signedIn) });
    assert.equal(await withToken.page.NativeShell.hasSavedSession, true);
    const without = runPage({ href: IOS_PAGE.href, Capacitor: fakeCapacitor('ios', allPlugins()) });
    assert.equal(await without.page.NativeShell.hasSavedSession, false);
  });

  it('still says it is the app when a plugin is missing', () => {
    const plugins = allPlugins();
    delete plugins.App;
    const { page, errors } = runPage({
      href: ANDROID_PAGE.href, Capacitor: fakeCapacitor('android', plugins),
    });
    assert.equal(page.NativeShell.isNative, true);
    assert.equal(page.NativeShell.platform, 'android');
    assert.equal(page.NativeShell.siteOrigin, API_ORIGIN);
    assert.equal(errors.length, 1);
  });

  it('still says it is the app when the platform cannot be read', () => {
    const Capacitor = fakeCapacitor('ios', allPlugins());
    Capacitor.getPlatform = () => { throw new Error('no platform'); };
    const { page } = runPage({ href: IOS_PAGE.href, Capacitor });
    assert.equal(page.NativeShell.isNative, true);
    assert.equal(page.NativeShell.platform, 'unknown');
    assert.equal(page.NativeShell.siteOrigin, API_ORIGIN);
  });

  it('fails sign-in and live sockets safely when setup broke', async () => {
    const plugins = allPlugins();
    delete plugins.Preferences;
    const { page } = runPage({
      href: IOS_PAGE.href, Capacitor: fakeCapacitor('ios', plugins),
    });
    await page.NativeShell.startGoogleSignIn();
    await page.NativeShell.startAppleSignIn();
    assert.deepEqual(page.document.events, [SIGN_IN_FAILED, SIGN_IN_FAILED]);

    const socket = page.NativeShell.openLiveSocket('/api/lyrics/p/live?protocol=1');
    const codes = [];
    socket.onclose = event => codes.push(event.code);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(codes, [ABNORMAL_CLOSE]);
    assert.equal(socket.readyState, CLOSED);
  });

  // Stands in for the StoreKit plugin: records each call and keeps the
  // transaction listeners so a test can fire the event and see them removed.
  function fakeAppStore() {
    const store = { calls: [], listeners: new Map() };
    store.buy = async options => { store.calls.push(['buy', options]); return {}; };
    store.addListener = async (name, callback) => {
      store.listeners.set(callback, name);
      return { remove: async () => { store.listeners.delete(callback); } };
    };
    store.fire = (name, data) => {
      for (const [callback, listened] of store.listeners) {
        if (listened === name) callback(data);
      }
    };
    return store;
  }

  function runIosWithStore(store) {
    const plugins = { ...allPlugins(), AppStore: store };
    return runPage({ href: IOS_PAGE.href, Capacitor: fakeCapacitor('ios', plugins) });
  }

  it('gives the website no app store', () => {
    const { page } = runPage({ href: `${WEB_ORIGIN}/` });
    assert.equal(page.NativeShell.appStore, null);
  });

  it('gives Android no app store', () => {
    const plugins = { ...allPlugins(), AppStore: fakeAppStore() };
    const { page } = runPage({
      href: ANDROID_PAGE.href, Capacitor: fakeCapacitor('android', plugins),
    });
    assert.equal(page.NativeShell.appStore, null);
  });

  it('gives iOS no app store when the plugin is missing, and still sets up', () => {
    const { page, errors } = runPage({
      href: IOS_PAGE.href, Capacitor: fakeCapacitor('ios', allPlugins()),
    });
    assert.equal(page.NativeShell.appStore, null);
    assert.equal(typeof page.NativeShell.startAppleSignIn, 'function');
    assert.deepEqual(errors, []);
  });

  it('passes the item id and the account token to the plugin on buy', async () => {
    const store = fakeAppStore();
    const { page } = runIosWithStore(store);
    await page.NativeShell.appStore.buy('item-a', 'token-b');
    assert.deepEqual(
      JSON.parse(JSON.stringify(store.calls)),
      [['buy', { id: 'item-a', accountToken: 'token-b' }]],
    );
  });

  it('passes the review calls to the plugin', async () => {
    const store = fakeAppStore();
    store.requestReview = async () => { store.calls.push(['requestReview']); };
    store.writeReview = async options => { store.calls.push(['writeReview', options]); };
    const { page } = runIosWithStore(store);
    await page.NativeShell.appStore.requestReview();
    await page.NativeShell.appStore.writeReview('123');
    assert.deepEqual(
      JSON.parse(JSON.stringify(store.calls)),
      [['requestReview'], ['writeReview', { appId: '123' }]],
    );
  });

  it('passes the ad token call to the plugin', async () => {
    const store = fakeAppStore();
    store.adToken = async () => ({ token: 'from-phone' });
    const { page } = runIosWithStore(store);
    assert.equal((await page.NativeShell.appStore.adToken()).token, 'from-phone');
  });

  it('forwards the transaction event, and its unsubscribe removes the listener', async () => {
    const store = fakeAppStore();
    const { page } = runIosWithStore(store);
    const received = [];
    const unsubscribe = page.NativeShell.appStore.onTransaction(data => received.push(data));
    await new Promise(resolve => setTimeout(resolve, 0));
    const event = { signedTransaction: 'signed', transactionId: '7' };
    store.fire('transaction', event);
    assert.deepEqual(received, [event]);

    unsubscribe();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(store.listeners.size, 0);
    store.fire('transaction', event);
    assert.equal(received.length, 1);
  });

  it('gives the early shell no app store when setup breaks', () => {
    const plugins = { ...allPlugins(), AppStore: fakeAppStore() };
    delete plugins.Preferences;
    const { page, errors } = runPage({
      href: IOS_PAGE.href, Capacitor: fakeCapacitor('ios', plugins),
    });
    assert.equal(page.NativeShell.isNative, true);
    assert.equal(page.NativeShell.appStore, null);
    assert.equal(errors.length, 1);
  });
});

describe('makeGlassBar', () => {
  // Stands in for the GlassBar plugin: records each call and keeps the tap
  // listeners so a test can fire a tap.
  function fakeGlassBar({ available = async () => ({ available: true }) } = {}) {
    const bar = { calls: [], listeners: [] };
    bar.available = available;
    bar.show = async (state) => { bar.calls.push(['show', state]); return { height: 70 }; };
    bar.update = async (state) => { bar.calls.push(['update', state]); return {}; };
    bar.hide = async () => { bar.calls.push(['hide']); return {}; };
    bar.addListener = async (name, callback) => {
      bar.listeners.push([name, callback]);
      return { remove: async () => {} };
    };
    bar.fire = (name, data) => {
      for (const [listened, callback] of bar.listeners) {
        if (listened === name) callback(data);
      }
    };
    return bar;
  }

  it('is null off iOS', () => {
    assert.equal(shell.makeGlassBar(fakeGlassBar(), 'android'), null);
  });

  it('is null without the plugin', () => {
    assert.equal(shell.makeGlassBar(undefined, 'ios'), null);
  });

  it('says unavailable when the plugin fails', async () => {
    const bar = shell.makeGlassBar(fakeGlassBar({ available: async () => { throw new Error('no'); } }), 'ios');
    assert.equal(await bar.available(), false);
  });

  it('says what the plugin says about being available', async () => {
    assert.equal(await shell.makeGlassBar(fakeGlassBar(), 'ios').available(), true);
    const off = fakeGlassBar({ available: async () => ({ available: false }) });
    assert.equal(await shell.makeGlassBar(off, 'ios').available(), false);
  });

  it('passes calls and taps through', async () => {
    const plugin = fakeGlassBar();
    const bar = shell.makeGlassBar(plugin, 'ios');
    const state = { on: { syllables: true, 'rhyme-scheme': false, 'internal-rhymes': false }, dark: true };
    assert.deepEqual(await bar.show(state), { height: 70 });
    await bar.update(state);
    await bar.hide();
    assert.deepEqual(plugin.calls, [['show', state], ['update', state], ['hide']]);

    const taps = [];
    bar.onTap((id) => taps.push(id));
    await new Promise((resolve) => setTimeout(resolve, 0));
    plugin.fire('glassBarTap', { id: 'notebook' });
    assert.deepEqual(taps, ['notebook']);
  });

  it('the app hands the page the glass bar on iOS only', () => {
    const SHELL_SOURCE = readFileSync(new URL('../../native-shell.js', import.meta.url), 'utf8');
    function run(href, platform, plugins) {
      const page = {
        URL, location: new URL(href), Capacitor: platform && {
          isNativePlatform: () => true, getPlatform: () => platform, Plugins: plugins,
        },
        document: { addEventListener: () => {}, documentElement: { classList: { toggle() {} } } },
        fetch: async () => Response.json({}), WebSocket: class {},
        NativeSocket: { TicketSocket }, console: { error: () => {} }, setTimeout, crypto: globalThis.crypto,
      };
      vm.runInNewContext(SHELL_SOURCE, page);
      return page.NativeShell;
    }
    const plugins = {
      Preferences: fakePreferences(), Browser: { open: async () => {} },
      App: { addListener: () => {} }, AppleSignIn: {}, GlassBar: fakeGlassBar(),
    };
    assert.equal(typeof run(IOS_PAGE.href, 'ios', plugins).glassBar.onTap, 'function');
    assert.equal(run(ANDROID_PAGE.href, 'android', plugins).glassBar, null);
    assert.equal(run('https://lyriclike.com/', null).glassBar, null);
  });
});

describe('makeGlassButtons', () => {
  // Stands in for the GlassBar plugin's button calls and their listeners.
  function fakePlugin() {
    const plugin = { calls: [], listeners: [] };
    plugin.available = async () => ({ available: true });
    plugin.setButtons = async (state) => { plugin.calls.push(['set', state]); return {}; };
    plugin.clearButtons = async () => { plugin.calls.push(['clear']); return {}; };
    plugin.addListener = async (name, callback) => {
      plugin.listeners.push([name, callback]);
      return { remove: async () => {} };
    };
    plugin.fire = (name, data) => {
      for (const [listened, callback] of plugin.listeners) {
        if (listened === name) callback(data);
      }
    };
    return plugin;
  }

  it('is null off iOS or without the plugin', () => {
    assert.equal(shell.makeGlassButtons(fakePlugin(), 'android'), null);
    assert.equal(shell.makeGlassButtons(undefined, 'ios'), null);
  });

  it('passes calls, taps, holds and flicks through', async () => {
    const plugin = fakePlugin();
    const buttons = shell.makeGlassButtons(plugin, 'ios');
    assert.equal(await buttons.available(), true);
    const state = { dark: true, buttons: [], images: {} };
    await buttons.set(state);
    await buttons.clear();
    assert.deepEqual(plugin.calls, [['set', state], ['clear']]);

    const heard = [];
    buttons.onTap((id) => heard.push(['tap', id]));
    buttons.onHold((id, phase) => heard.push(['hold', id, phase]));
    buttons.onFlick((id) => heard.push(['flick', id]));
    await new Promise((resolve) => setImmediate(resolve));
    plugin.fire('glassButtonTap', { id: 'share-btn-phone' });
    plugin.fire('glassButtonHold', { id: 'rhymes-chip', phase: 'start' });
    plugin.fire('glassButtonFlick', { id: 'rhymes-chip' });
    assert.deepEqual(heard, [['tap', 'share-btn-phone'], ['hold', 'rhymes-chip', 'start'], ['flick', 'rhymes-chip']]);
  });
});
