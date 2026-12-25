// POST /api/ad-source { token }
//
// Asks Apple whether this person's iPhone download came from one of our App
// Store ads, and keeps the answer with the account, so whether people from
// ads keep writing can be read. The token is made by the phone (ad-source.js)
// and lasts a day; it is passed to Apple and never kept.
//
// 204: settled, don't ask again. 503: Apple has no answer yet, try later.

import { HOUR_MS, checkRateLimit, rateLimitedResponse } from '../_ratelimit.js';
import { readJsonBody } from '../_request.js';
import { jsonError, requireUser } from '../_shared.js';

const APPLE_URL = 'https://api-adservices.apple.com/api/v1/';
const APPLE_TIMEOUT_MS = 8000;
// The app tries at most three times per launch.
const ASKS_PER_HOUR = 20;
const TOKEN_PATTERN = /^[A-Za-z0-9+/_=-]{1,4096}$/;
// What Apple answers on a phone in developer mode: made-up ids.
const TEST_CAMPAIGN_ID = 1234567890;
const MAX_TYPE_CHARS = 20;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_TRY_LATER = 503;

const settled = () => new Response(null, { status: HTTP_NO_CONTENT });

function hasAnswer(env, userId) {
  return env.lyricalmiracle_db.prepare('SELECT 1 FROM ad_sources WHERE user_id = ?').bind(userId).first();
}

// Apple's record, or null when it can't answer right now: the record isn't
// ready (404), the token ran out, or its server is down.
async function askApple(token) {
  try {
    const response = await fetch(APPLE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: token,
      signal: AbortSignal.timeout(APPLE_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const record = await response.json();
    return typeof record?.attribution === 'boolean' ? record : null;
  } catch {
    return null;
  }
}

const idOrNull = value => (Number.isSafeInteger(value) ? value : null);
const typeOrNull = value => (typeof value === 'string' ? value.slice(0, MAX_TYPE_CHARS) : null);

function keepAnswer(env, userId, record, now) {
  // Ids next to a "no" would mean nothing.
  const ad = record.attribution ? record : {};
  return env.lyricalmiracle_db.prepare(
    'INSERT INTO ad_sources (user_id, is_from_ad, campaign_id, ad_group_id, keyword_id, ' +
    'claim_type, conversion_type, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING'
  ).bind(
    userId, record.attribution ? 1 : 0,
    idOrNull(ad.campaignId), idOrNull(ad.adGroupId), idOrNull(ad.keywordId),
    typeOrNull(ad.claimType), typeOrNull(ad.conversionType), now,
  ).run();
}

export async function onRequestPost({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const body = await readJsonBody(request);
  if (!body || typeof body.token !== 'string' || !TOKEN_PATTERN.test(body.token)) {
    return jsonError(HTTP_BAD_REQUEST, 'bad_request', 'Send { "token": the token from the phone }.');
  }
  if (await hasAnswer(env, user.id)) return settled();
  const limit = await checkRateLimit(env, `ad-source:${user.id}`, ASKS_PER_HOUR, HOUR_MS);
  if (!limit.allowed) return rateLimitedResponse(limit.retryAfterSeconds);
  const record = await askApple(body.token);
  if (!record) return jsonError(HTTP_TRY_LATER, 'try_later', 'Apple has no answer yet.');
  if (record.campaignId !== TEST_CAMPAIGN_ID) await keepAnswer(env, user.id, record, Date.now());
  return settled();
}
