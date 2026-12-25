// Whether an iPhone download came from one of our App Store ads: the phone's
// token goes to Apple once, and Apple's first answer is kept with the account.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, it } from 'node:test';
import vm from 'node:vm';

import * as adSource from '../../functions/api/ad-source.js';
import { BASE_URL, addGoogleUser, addSession, makeEnv, query } from '../support/auth-harness.mjs';

const SESSION = 'a'.repeat(64);
const PHONE_TOKEN = 'abc+/=123';
const FROM_AD = Object.freeze({
  attribution: true, orgId: 1, campaignId: 542370539, adGroupId: 542317095, keywordId: 87675432,
  claimType: 'Click', conversionType: 'Download', clickDate: '2026-12-01T17:17Z', countryOrRegion: 'US',
});
const PAGE_SOURCE = readFileSync(new URL('../../ad-source.js', import.meta.url), 'utf8');
const realFetch = globalThis.fetch;

let env;
let userId;
let asks;

function stubApple(answer) {
  globalThis.fetch = async (url, options) => {
    asks.push({ url: String(url), body: options.body, type: options.headers['Content-Type'] });
    return answer();
  };
}

function post(body, headers = { Cookie: `sid=${SESSION}` }) {
  return adSource.onRequestPost({
    request: new Request(`${BASE_URL}/api/ad-source`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    env,
  });
}

const rows = () => query(env, 'SELECT * FROM ad_sources');

describe('POST /api/ad-source', () => {
  beforeEach(async () => {
    env = makeEnv();
    userId = await addGoogleUser(env);
    await addSession(env, userId, SESSION);
    asks = [];
    stubApple(() => Response.json(FROM_AD));
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('sends the token to Apple as plain text and keeps which ad it was', async () => {
    assert.equal((await post({ token: PHONE_TOKEN })).status, 204);
    assert.deepEqual(asks, [
      { url: 'https://api-adservices.apple.com/api/v1/', body: PHONE_TOKEN, type: 'text/plain' },
    ]);
    const [{ checked_at: checkedAt, ...row }] = await rows();
    assert.ok(checkedAt > 0);
    assert.deepEqual({ ...row }, {
      user_id: userId, is_from_ad: 1, campaign_id: 542370539, ad_group_id: 542317095,
      keyword_id: 87675432, claim_type: 'Click', conversion_type: 'Download',
    });
  });

  it('keeps a plain no', async () => {
    stubApple(() => Response.json({ attribution: false }));
    assert.equal((await post({ token: PHONE_TOKEN })).status, 204);
    const [row] = await rows();
    assert.equal(row.is_from_ad, 0);
    assert.equal(row.campaign_id, null);
  });

  it('keeps the first answer and does not ask Apple again', async () => {
    await post({ token: PHONE_TOKEN });
    stubApple(() => Response.json({ attribution: false }));
    assert.equal((await post({ token: PHONE_TOKEN })).status, 204);
    assert.equal(asks.length, 1);
    assert.equal((await rows())[0].is_from_ad, 1);
  });

  const noAnswers = {
    'has no record yet': () => new Response(null, { status: 404 }),
    'is down': () => { throw new TypeError('network'); },
    'answers with something else': () => Response.json(null),
  };
  for (const [what, answer] of Object.entries(noAnswers)) {
    it(`says try later and keeps nothing when Apple ${what}`, async () => {
      stubApple(answer);
      assert.equal((await post({ token: PHONE_TOKEN })).status, 503);
      assert.deepEqual(await rows(), []);
    });
  }

  it("does not keep Apple's made-up test answer", async () => {
    stubApple(() => Response.json({ ...FROM_AD, campaignId: 1234567890 }));
    assert.equal((await post({ token: PHONE_TOKEN })).status, 204);
    assert.deepEqual(await rows(), []);
  });

  it('refuses a missing or odd token, and anyone signed out', async () => {
    assert.equal((await post({})).status, 400);
    assert.equal((await post({ token: 'two words' })).status, 400);
    assert.equal((await post({ token: PHONE_TOKEN }, {})).status, 401);
    assert.deepEqual(asks, []);
  });

  it('stops asking Apple after 20 tries in an hour', async () => {
    stubApple(() => new Response(null, { status: 404 }));
    for (let i = 0; i < 20; i += 1) await post({ token: PHONE_TOKEN });
    const refused = await post({ token: PHONE_TOKEN });
    assert.equal(refused.status, 429);
    assert.ok(Number(refused.headers.get('Retry-After')) > 0);
    assert.equal(asks.length, 20);
  });
});

// Just enough of the page for ad-source.js. Waits pass at once.
async function runPage({ user = { id: 'u' }, statuses = [204], settled = false, appStore } = {}) {
  const sent = [];
  const stored = new Map(settled ? [['ad_source_settled', '1']] : []);
  const listeners = [];
  const page = {
    console: { warn() {} },
    currentUser: user,
    NativeShell: { appStore: appStore === undefined ? { adToken: async () => ({ token: 't' }) } : appStore },
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
    document: { addEventListener: (name, run) => { if (name === 'auth-checked') listeners.push(run); } },
    setTimeout: run => setImmediate(run),
    fetch: async (url, options) => {
      sent.push([url, JSON.parse(options.body)]);
      return { ok: statuses[sent.length - 1] === 204 };
    },
  };
  page.window = page;
  vm.runInNewContext(PAGE_SOURCE, page);
  const settle = () => new Promise(resolve => { setTimeout(resolve, 30); });
  await settle();
  return { page, sent, stored, signIn: async next => {
    page.currentUser = next;
    listeners.forEach(run => run());
    await settle();
  } };
}

describe('the page asking', () => {
  it('sends the phone token once and remembers it is settled', async () => {
    const { sent, stored, signIn } = await runPage();
    await signIn({ id: 'u' });
    assert.deepEqual(sent, [['/api/ad-source', { token: 't' }]]);
    assert.equal(stored.get('ad_source_settled'), '1');
  });

  it('waits for a sign-in', async () => {
    const { sent, signIn } = await runPage({ user: null });
    assert.equal(sent.length, 0);
    await signIn({ id: 'u' });
    assert.equal(sent.length, 1);
  });

  it('tries three times, then leaves it for the next launch', async () => {
    const { sent, stored } = await runPage({ statuses: [503, 503, 503, 503] });
    assert.equal(sent.length, 3);
    assert.equal(stored.size, 0);
  });

  it('asks nothing once settled, or with no App Store', async () => {
    assert.equal((await runPage({ settled: true })).sent.length, 0);
    assert.equal((await runPage({ appStore: null })).sent.length, 0);
  });

  it('stays quiet when an older app has no such call', async () => {
    const appStore = { adToken: async () => { throw new Error('not implemented'); } };
    assert.equal((await runPage({ appStore })).sent.length, 0);
  });
});
