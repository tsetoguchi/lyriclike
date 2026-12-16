// A friend's invite holds through sign-up on the server, whatever browser
// sign-up ends in: the confirm link carries the code, the Google sign-in keeps
// it in a cookie beside its state, and the account takes it as it is made.
// The browser's own copy arriving after still hears that it worked.
//
//   node --test test/accounts/invite-carry.test.mjs

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import * as signup from '../../functions/api/auth/signup.js';
import * as confirm from '../../functions/api/auth/signup/confirm.js';
import * as googleCallback from '../../functions/api/auth/google/callback.js';
import * as googleStart from '../../functions/api/auth/google/start.js';
import * as invite from '../../functions/api/me/invite.js';
import { HOLD_COOKIE, bannerHold, holdCookie } from '../../functions/index.js';
import {
  BASE_URL, GOOD_PASSWORD, addSession, events, latestToken, makeEnv, post, query, stubServices,
  turnstileToken,
} from '../support/auth-harness.mjs';

const INVITER = 'inviter-1';
const CODE = 'abcdef0123';
const FRIEND_EMAIL = 'bea@example.com';

let env;
let services;

async function addInviter() {
  await env.lyricalmiracle_db.batch([
    env.lyricalmiracle_db.prepare(
      'INSERT INTO users (id, email, email_normalized, name, created_at) VALUES (?, ?, ?, ?, ?)'
    ).bind(INVITER, 'ann@example.com', 'ann@example.com', 'Ann', 1),
    env.lyricalmiracle_db.prepare(
      'INSERT INTO invite_codes (user_id, code, created_at) VALUES (?, ?, ?)'
    ).bind(INVITER, CODE, 1),
  ]);
}

async function invitesOf(email) {
  return query(env, `
    SELECT friend_invites.inviter_id FROM friend_invites
    JOIN users ON users.id = friend_invites.friend_id WHERE users.email_normalized = ?
  `, email);
}

beforeEach(async () => {
  env = makeEnv({
    GOOGLE_CLIENT_ID: 'google-client', GOOGLE_CLIENT_SECRET: 'google-secret',
    OAUTH_REDIRECT_URL: `${BASE_URL}/api/auth/google/callback`,
  });
  services = stubServices();
  await addInviter();
});

afterEach(() => {
  services.restore();
});

describe('sign-up by email', () => {
  function startSignup(extra = {}) {
    return post(signup, env, '/api/auth/signup', {
      email: FRIEND_EMAIL, password: GOOD_PASSWORD, turnstile: turnstileToken('signup'), ...extra,
    });
  }

  it('puts the invite in the confirm link, and the account takes it as it is made', async () => {
    assert.equal((await startSignup({ invite: CODE })).status, 202);
    const [mail] = services.mail;
    const token = latestToken(services, 'signup_token');
    assert.ok(mail.text.includes(`#signup_token=${token}&invite=${CODE}`));

    // Confirmed in another browser: only the link knows the code.
    const confirmed = await post(confirm, env, '/api/auth/signup/confirm', {
      token, password: GOOD_PASSWORD, invite: CODE,
    });
    assert.equal(confirmed.status, 201);
    assert.deepEqual((await invitesOf(FRIEND_EMAIL)).map(row => row.inviter_id), [INVITER]);
    assert.ok((await events(env)).includes('friend_invite_claimed'));
  });

  it('drops a badly shaped invite and still signs up', async () => {
    assert.equal((await startSignup({ invite: '<script>' })).status, 202);
    assert.doesNotMatch(services.mail[0].text, /invite=/);
    await post(confirm, env, '/api/auth/signup/confirm', {
      token: latestToken(services, 'signup_token'), password: GOOD_PASSWORD, invite: 'nope',
    });
    assert.deepEqual(await invitesOf(FRIEND_EMAIL), []);
  });

  it('a link without an invite makes no invite row', async () => {
    await startSignup();
    assert.doesNotMatch(services.mail[0].text, /invite=/);
    await post(confirm, env, '/api/auth/signup/confirm', {
      token: latestToken(services, 'signup_token'), password: GOOD_PASSWORD,
    });
    assert.deepEqual(await invitesOf(FRIEND_EMAIL), []);
  });

  it("the browser's own copy after it answers claimed, logged once", async () => {
    await startSignup({ invite: CODE });
    const confirmed = await post(confirm, env, '/api/auth/signup/confirm', {
      token: latestToken(services, 'signup_token'), password: GOOD_PASSWORD, invite: CODE,
    });
    const sid = /sid=([^;]+)/.exec(confirmed.headers.get('Set-Cookie'))[1];
    const again = await post(invite, env, '/api/me/invite', { code: CODE }, { cookie: `sid=${sid}` });

    assert.deepEqual(await again.json(), { claimed: true, rewarded: false, pages_per_friend: 2 });
    const claimed = (await events(env)).filter(event => event === 'friend_invite_claimed');
    assert.equal(claimed.length, 1);
  });
});

describe('sign-in with Google', () => {
  const originalFetch = globalThis.fetch;
  let profile;

  beforeEach(() => {
    profile = { sub: 'google-sub-bea', email: FRIEND_EMAIL, email_verified: true, name: 'Bea' };
    const mailFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const target = String(url);
      if (target.includes('oauth2.googleapis.com')) return Response.json({ access_token: 'access' });
      if (target.includes('googleapis.com/oauth2/v3/userinfo')) return Response.json(profile);
      return mailFetch(url, init);
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function setCookies(response) {
    return Object.fromEntries(response.headers.getSetCookie().map(line => {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      return [pair.slice(0, at), pair.slice(at + 1)];
    }));
  }

  async function start(query = '') {
    return googleStart.onRequestGet({ request: new Request(`${BASE_URL}/api/auth/google/start${query}`), env });
  }

  async function comeBack(cookie) {
    const request = new Request(`${BASE_URL}/api/auth/google/callback?code=abc&state=s`, {
      headers: { Cookie: `oauth_state=s; oauth_verifier=v; ${cookie}` },
    });
    const pending = [];
    const response = await googleCallback.onRequestGet({ request, env, waitUntil: p => pending.push(p) });
    await Promise.all(pending);
    return response;
  }

  it('keeps a well-shaped invite in a cookie beside the state, and clears it otherwise', async () => {
    assert.equal(setCookies(await start(`?invite=${CODE}`)).oauth_invite, CODE);
    // A start without a good code clears one an unfinished sign-in left.
    for (const query of ['?invite=nope', '']) {
      const line = (await start(query)).headers.getSetCookie().find(l => l.startsWith('oauth_invite='));
      assert.match(line, /^oauth_invite=;.*Max-Age=0/);
    }
    assert.equal(setCookies(await start(`?client=app&challenge=${'a'.repeat(64)}&invite=${CODE}`))
      .oauth_invite, CODE);
  });

  it('a new account takes the invite, and the cookie is cleared', async () => {
    const response = await comeBack(`oauth_invite=${CODE}`);
    assert.equal(response.status, 302);
    assert.deepEqual((await invitesOf(FRIEND_EMAIL)).map(row => row.inviter_id), [INVITER]);
    assert.equal(setCookies(response).oauth_invite, '');
  });

  it('an account made days ago takes nothing', async () => {
    await env.lyricalmiracle_db.batch([
      env.lyricalmiracle_db.prepare(
        'INSERT INTO users (id, email, email_normalized, name, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind('old-bea', FRIEND_EMAIL, FRIEND_EMAIL, 'Bea', 1),
      env.lyricalmiracle_db.prepare(
        'INSERT INTO identities (id, user_id, provider, provider_subject, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind('identity-old-bea', 'old-bea', 'google', profile.sub, 1),
    ]);
    await addSession(env, 'old-bea', 'old-bea-token');
    await comeBack(`oauth_invite=${CODE}`);
    assert.deepEqual(await invitesOf(FRIEND_EMAIL), []);
  });
});

describe("Safari's App Store banner on an invite visit", () => {
  const at = path => new URL(BASE_URL + path);

  it('is left out on the invite link, and the hold starts for a visitor', () => {
    assert.deepEqual(bannerHold(at(`/?invite=${CODE}`), {}), { isHeld: true, startsHold: true });
  });

  it('stays out on later visits until the visitor signs in', () => {
    assert.deepEqual(bannerHold(at('/'), { [HOLD_COOKIE]: '1' }), { isHeld: true, startsHold: false });
    assert.deepEqual(bannerHold(at('/'), { [HOLD_COOKIE]: '1', sid: 'x' }),
      { isHeld: false, startsHold: false });
  });

  it('shows as before on every other visit', () => {
    assert.deepEqual(bannerHold(at('/'), {}), { isHeld: false, startsHold: false });
    assert.deepEqual(bannerHold(at('/?rhymes=love'), {}), { isHeld: false, startsHold: false });
  });

  it('a signed-in person opening an invite link starts no hold', () => {
    assert.deepEqual(bannerHold(at(`/?invite=${CODE}`), { sid: 'x' }), { isHeld: true, startsHold: false });
  });

  it('the hold cookie lasts a day and stays out of scripts', () => {
    const cookie = holdCookie(at('/'));
    assert.match(cookie, /^invite_hold=1; HttpOnly; Secure; SameSite=Lax; Max-Age=86400; Path=\/$/);
  });
});
