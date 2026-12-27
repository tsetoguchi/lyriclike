// The Google photo in the account button. The callback keeps the link Google
// sends, /api/me hands it to the page, and the page puts it over the letter,
// falling back to the letter when it fails to load.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, it } from 'node:test';
import vm from 'node:vm';

import { googlePhotoUrl } from '../../functions/_avatar.js';
import { describeAccount } from '../../functions/_accounts.js';
import * as callback from '../../functions/api/auth/google/callback.js';
import { createFakeD1 } from '../support/fake-d1.mjs';
import { loadMobileView } from '../support/mobile-view.mjs';

const BASE_URL = 'https://lyriclike.com';
const PHOTO = 'https://lh3.googleusercontent.com/a/ACg8ocK-photo=s96-c';

describe('which photo links are kept', () => {
  it('keeps an https link on Google\'s photo host', () => {
    assert.equal(googlePhotoUrl(PHOTO), PHOTO);
  });

  const refused = [
    ['plain http', 'http://lh3.googleusercontent.com/a/x'],
    ['another host', 'https://example.com/a.png'],
    ['a look-alike host', 'https://googleusercontent.com.example.com/a'],
    ['a script link', 'javascript:alert(1)'],
    ['not a link', 'photo'],
    ['nothing', undefined],
    ['a very long link', `https://lh3.googleusercontent.com/${'a'.repeat(3000)}`],
  ];
  for (const [label, value] of refused) {
    it(`drops ${label}`, () => assert.equal(googlePhotoUrl(value), null));
  }
});

describe('Google sign-in keeps the photo', () => {
  const originalFetch = globalThis.fetch;
  let env;
  let profile;

  function setUp(db) {
    env = {
      lyricalmiracle_db: db,
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      OAUTH_REDIRECT_URL: BASE_URL + '/api/auth/google/callback',
      APP_BASE_URL: BASE_URL,
    };
  }

  beforeEach(() => {
    setUp(createFakeD1());
    profile = { sub: 'sub-a', email: 'ann@example.com', email_verified: true, name: 'Ann', picture: PHOTO };
    globalThis.fetch = async url => (String(url).includes('oauth2.googleapis.com')
      ? Response.json({ access_token: 'access' })
      : Response.json(profile));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  async function signIn() {
    const request = new Request(`${BASE_URL}/api/auth/google/callback?code=abc&state=s`, {
      headers: { Cookie: 'oauth_state=s; oauth_verifier=v' },
    });
    const pending = [];
    const response = await callback.onRequestGet({ request, env, waitUntil: p => pending.push(p) });
    await Promise.all(pending);
    return response;
  }

  async function storedPhoto() {
    const row = await env.lyricalmiracle_db.prepare('SELECT avatar_url FROM users').first();
    return row.avatar_url;
  }

  it('stores the photo for a new account', async () => {
    assert.equal((await signIn()).status, 302);
    assert.equal(await storedPhoto(), PHOTO);
  });

  it('updates it when the Google photo changes, and clears it when it goes', async () => {
    await signIn();
    profile = { ...profile, picture: PHOTO.replace('photo', 'newer') };
    await signIn();
    assert.equal(await storedPhoto(), profile.picture);

    profile = { ...profile, picture: undefined };
    await signIn();
    assert.equal(await storedPhoto(), null);
  });

  it('stores nothing for a link off Google\'s photo host', async () => {
    profile = { ...profile, picture: 'https://example.com/a.png' };
    await signIn();
    assert.equal(await storedPhoto(), null);
  });

  it('hands the photo to the page', async () => {
    await signIn();
    const { id } = await env.lyricalmiracle_db.prepare('SELECT id FROM users').first();
    assert.equal((await describeAccount(env, id)).avatar_url, PHOTO);
  });

  it('still signs in and answers before the database has the column', async () => {
    setUp(createFakeD1({ through: '0016' }));
    assert.equal((await signIn()).status, 302);
    const { id } = await env.lyricalmiracle_db.prepare('SELECT id FROM users').first();
    const account = await describeAccount(env, id);
    assert.equal(account.email, 'ann@example.com');
    assert.equal(account.avatar_url, null);
  });
});

// Just enough of the page for auth.js to draw the account button.
function fakeElement(tag = 'span') {
  const classes = new Set();
  const listeners = {};
  return {
    tag, style: {}, parentElement: null, children: [],
    _text: '',
    get textContent() { return this._text; },
    set textContent(value) { this._text = value; this.children = []; },
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
    },
    addEventListener(type, handler) { listeners[type] = handler; },
    fire(type) { listeners[type](); },
    setAttribute() {},
    appendChild(child) { child.parentElement = this; this.children.push(child); },
    remove() {
      const parent = this.parentElement;
      if (parent) parent.children = parent.children.filter(child => child !== this);
    },
  };
}

function loadAuth() {
  const elements = new Map();
  const byId = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const context = {
    document: {
      getElementById: byId,
      createElement: fakeElement,
      querySelector: () => null,
      addEventListener() {},
      dispatchEvent() {},
      body: fakeElement(),
      documentElement: fakeElement(),
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: async () => ({ ok: false, status: 401, json: async () => null }),
    Event: class {},
    NotebookList: { load() {} },
    setSignedInProperty() {},
    trackEventOnce() {},
  };
  context.window = context;
  loadMobileView(context);
  vm.runInNewContext(readFileSync(new URL('../../auth.js', import.meta.url), 'utf8'), context);
  return { context, slot: byId('account-initial') };
}

describe('the account button', () => {
  it('puts the photo over the letter, sent with no referrer', () => {
    const { context, slot } = loadAuth();
    context.drawAccountInitial({ email: 'ann@example.com', avatar_url: PHOTO });

    const [photo] = slot.children;
    assert.equal(slot.textContent, 'A');
    assert.equal(photo.tag, 'img');
    assert.equal(photo.src, PHOTO);
    assert.equal(photo.alt, '');
    assert.equal(photo.referrerPolicy, 'no-referrer');
    assert.equal(slot.classList.contains('has-photo'), true);
  });

  it('goes back to the letter when the photo fails to load', () => {
    const { context, slot } = loadAuth();
    context.drawAccountInitial({ email: 'ann@example.com', avatar_url: PHOTO });
    slot.children[0].fire('error');

    assert.equal(slot.children.length, 0);
    assert.equal(slot.classList.contains('has-photo'), false);
    assert.equal(slot.textContent, 'A');
  });

  it('shows only the letter with no photo, even after a photo was shown', () => {
    const { context, slot } = loadAuth();
    context.drawAccountInitial({ email: 'ann@example.com', avatar_url: PHOTO });
    context.drawAccountInitial({ email: 'bob@example.com', avatar_url: null });

    assert.equal(slot.children.length, 0);
    assert.equal(slot.classList.contains('has-photo'), false);
    assert.equal(slot.textContent, 'B');
  });
});
