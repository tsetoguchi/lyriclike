// Account lookups and the session hand-off shared by the password routes, the
// Google callback and /api/me.

import { cancelPendingDeletion } from './_account-deletion.js';
import { findAvatar } from './_avatar.js';
import { bonusPagesPerFriend } from './_friend-invites.js';
import { findLimits, isLimitsEnforced } from './_limits.js';
import { isLiveFor } from './_live.js';
import {
  PASSWORD_PROBLEM, PASSWORD_PROBLEM_MESSAGE, checkPasswordPolicy, isBreachedPassword,
  verifyPassword,
} from './_password.js';
import {
  MINUTE_MS, hitRateLimit, peekRateLimit, rateLimitedResponse,
} from './_ratelimit.js';
import {
  SESSION_COOKIE_MAX_AGE, createSession, isFromApp, jsonError, randomHex, sessionCookie,
  sessionTokenFrom, sha256Hex,
} from './_shared.js';

const RESET_TOKEN_BYTES = 32;
const RESET_TOKEN_LIFETIME_MS = 30 * 60 * 1000;
const TOKEN_HEX_LENGTH = RESET_TOKEN_BYTES * 2;
const WRONG_PASSWORDS_ALLOWED = 5;
const WRONG_PASSWORD_WINDOW_MS = 15 * MINUTE_MS;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;

// Emailed tokens are 32 random bytes as hex. Anything else cannot be one, so
// it is refused before the database is asked.
export function isTokenShaped(token) {
  return typeof token === 'string' && token.length === TOKEN_HEX_LENGTH && /^[0-9a-f]+$/.test(token);
}

export function findUserByEmail(env, emailNormalized) {
  return env.lyricalmiracle_db.prepare(
    'SELECT id, email, email_normalized, name, password_hash FROM users WHERE email_normalized = ?'
  ).bind(emailNormalized).first();
}

// What the client is told about an account. D1 returns 0/1 for the password
// flag, so it is converted here: a strict `=== false` on the client would
// never match otherwise.
export async function describeAccount(env, userId) {
  const row = await env.lyricalmiracle_db.prepare(`
    SELECT id, email, name, created_at, password_hash IS NOT NULL AS has_password,
      (SELECT group_concat(provider) FROM identities WHERE user_id = users.id) AS providers,
      (SELECT count(*) FROM lyrics WHERE user_id = users.id) AS page_count
    FROM users WHERE id = ?
  `).bind(userId).first();
  if (!row) return null;
  const limits = await findLimits(env, row.id);
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    // The account button's photo (picked, else Google's), or null for the letter.
    avatar_url: await findAvatar(env, row.id),
    has_password: Boolean(row.has_password),
    providers: row.providers ? row.providers.split(',').sort() : [],
    // The Share button follows live editing's switch (spec §8).
    can_share: isLiveFor(env, row.id),
    // Only pages this account owns count; pages shared with it never do.
    page_count: row.page_count,
    page_limit: limits.pageLimit,
    people_limit: limits.peopleLimit,
    limits_enforced: isLimitsEnforced(env),
    // At 0 a friend earns no pages, so the Invite button has nothing to offer.
    invite_pages_per_friend: bonusPagesPerFriend(env),
    extension_script_url: extensionScriptUrl(env),
    // The "your song is waiting" email, on unless turned off.
    reminders_on: await isRemindersOn(env, row.id),
    // "What brings you to LyricLike?" is still to be asked (welcome-question.js).
    welcome_due: await isWelcomeDue(env, row),
    // The one-time question still to be asked (question-card.js): 'drafts',
    // 'replace', or null.
    question_due: await findQuestionDue(env, row),
    // When a sign-in last kept this account from deletion, so the page can
    // say so once (account-security.js). Null if it never has.
    deletion_cancelled_at: await findDeletionCancelledAt(env, row.id),
  };
}

// Its own query, like isRemindersOn: a database not yet migrated (no
// deletion_cancelled_at column) has never kept an account.
async function findDeletionCancelledAt(env, userId) {
  try {
    const row = await env.lyricalmiracle_db.prepare(
      'SELECT deletion_cancelled_at FROM users WHERE id = ?'
    ).bind(userId).first();
    return row ? row.deletion_cancelled_at : null;
  } catch (err) {
    console.error('deletion notice read failed', err);
    return null;
  }
}

// The answers "What brings you to LyricLike?" takes, Skip included.
export const WELCOME_ANSWERS = Object.freeze(['one_song', 'often', 'trying', 'rhymes', 'skipped']);
// Asked only in an account's first week, so nobody who has used LyricLike for
// months is asked why they came.
const WELCOME_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// Its own query, like isRemindersOn: a database not yet migrated (no
// welcome_answers table) asks nobody.
async function isWelcomeDue(env, row) {
  if (Date.now() - row.created_at > WELCOME_WINDOW_MS) return false;
  try {
    const answered = await env.lyricalmiracle_db.prepare(
      'SELECT 1 FROM welcome_answers WHERE user_id = ?'
    ).bind(row.id).first();
    return !answered;
  } catch (err) {
    console.error('welcome answer read failed', err);
    return false;
  }
}

// The one-time question (question-card.js) waits until the welcome question's
// week is over, so nobody is asked two things in their first week.
const QUESTION_WAIT_MS = WELCOME_WINDOW_MS;
// Saves in total, autosaves included: enough to mean real writing.
const DRAFTS_QUESTION_SAVES = 50;
// The two questions: going back to an earlier draft, or what they'd use instead.
export const QUESTIONS = Object.freeze(['drafts', 'replace']);
// How the card was put away. Emailed rows are written by hand, never by the page.
export const QUESTION_STATUSES = Object.freeze(['closed', 'answered']);
// Sent as the card opens. Only counted: the question stays due.
export const QUESTION_SHOWN = 'shown';

// Which question this writer gets: going back to an earlier draft for someone
// who has written a lot, otherwise what they'd use instead.
export async function pickQuestion(env, userId) {
  const row = await env.lyricalmiracle_db.prepare(
    'SELECT COALESCE(SUM(revision), 0) AS saves FROM lyrics WHERE user_id = ?'
  ).bind(userId).first();
  return row && row.saves >= DRAFTS_QUESTION_SAVES ? 'drafts' : 'replace';
}

// 'drafts', 'replace', or null when not due: once per person, ever, whether
// they were emailed, closed it or answered it. The cheap checks go first; the
// save count only runs for someone still to be asked. Its own query, like
// isWelcomeDue: a database not yet migrated asks nobody.
async function findQuestionDue(env, row) {
  if (Date.now() - row.created_at <= QUESTION_WAIT_MS) return null;
  try {
    const asked = await env.lyricalmiracle_db.prepare(
      'SELECT 1 FROM question_answers WHERE user_id = ?'
    ).bind(row.id).first();
    return asked ? null : await pickQuestion(env, row.id);
  } catch (err) {
    console.error('question read failed', err);
    return null;
  }
}

// Its own query, so a database not yet migrated (no reminder_opt_outs table)
// still answers every account; reminders then read as on.
async function isRemindersOn(env, userId) {
  try {
    const row = await env.lyricalmiracle_db.prepare(
      'SELECT 1 AS off FROM reminder_opt_outs WHERE user_id = ?'
    ).bind(userId).first();
    return !row;
  } catch (err) {
    console.error('reminder setting read failed', err);
    return true;
  }
}

// The optional extension script must be a path on this site, since the CSP
// only runs 'self'. "//host" and "/\host" (browsers read "\" as "/") are
// other origins.
export function extensionScriptUrl(env) {
  const url = env.EXTENSION_SCRIPT_URL;
  if (typeof url !== 'string' || !url.startsWith('/')) return null;
  const second = url.charAt(1);
  return second === '/' || second === '\\' ? null : url;
}

// Signs the person in: a fresh session, its cookie, and the account in the
// body so the client needs no second /api/me call. A session the browser
// already held is dropped, so signing in as someone else never leaves the old
// one alive. The app gets the token in the body instead of a cookie.
export async function signedInResponse(env, request, userId, status) {
  const previous = sessionTokenFrom(request);
  if (previous) {
    await env.lyricalmiracle_db.prepare('DELETE FROM sessions WHERE id = ?')
      .bind(await sha256Hex(previous)).run();
  }

  const token = await createSession(env, userId);
  await cancelPendingDeletion(env, request, userId);
  const account = await describeAccount(env, userId);
  if (isFromApp(request)) return Response.json({ user: account, token }, { status });

  const headers = new Headers();
  headers.append('Set-Cookie',
    sessionCookie(token, new URL(request.url), { maxAge: SESSION_COOKIE_MAX_AGE }));
  return Response.json({ user: account }, { status, headers });
}

// Replaces any outstanding reset link for the account with a new one and
// returns the raw token to email. Only its hash is stored.
export async function issueResetToken(env, userId, emailNormalized) {
  const token = randomHex(RESET_TOKEN_BYTES);
  const now = Date.now();
  await env.lyricalmiracle_db.batch([
    env.lyricalmiracle_db.prepare('DELETE FROM reset_tokens WHERE user_id = ?').bind(userId),
    env.lyricalmiracle_db.prepare(`
      INSERT INTO reset_tokens (token_hash, user_id, email_normalized, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(await sha256Hex(token), userId, emailNormalized, now + RESET_TOKEN_LIFETIME_MS, now),
  ]);
  return token;
}

// A new password has to pass the length rules and must not be a known
// breached one. Returns the 400 to send, or null when it is fine.
export async function rejectNewPassword(password, email) {
  const problem = checkPasswordPolicy(password, email)
    || (await isBreachedPassword(password) ? PASSWORD_PROBLEM.BREACHED : null);
  return problem ? jsonError(HTTP_BAD_REQUEST, problem, PASSWORD_PROBLEM_MESSAGE[problem]) : null;
}

// Asks a signed-in person for their password again before a change that locks
// others out or cannot be undone. Wrong answers are counted per account, not
// per IP, so a stolen session gets 5 guesses per 15 minutes wherever it is
// used from. The 403 is not a 401: the session is fine, and the client must
// not treat it as signed out. Returns { response } to send back, or
// { passwordHash } (the stored hash that matched).
export async function checkCurrentPassword(env, userId, password) {
  const key = `reauth:${userId}`;
  const limit = await peekRateLimit(env, key, WRONG_PASSWORDS_ALLOWED, WRONG_PASSWORD_WINDOW_MS);
  if (!limit.allowed) return { response: rateLimitedResponse(limit.retryAfterSeconds) };

  const row = await env.lyricalmiracle_db.prepare(
    'SELECT password_hash FROM users WHERE id = ?'
  ).bind(userId).first();
  if (!row || !row.password_hash) {
    return { response: jsonError(HTTP_CONFLICT, 'no_password', "This account doesn't have a password.") };
  }

  if (typeof password === 'string' && await verifyPassword(password, row.password_hash, env)) {
    return { passwordHash: row.password_hash };
  }
  await hitRateLimit(env, key, WRONG_PASSWORD_WINDOW_MS);
  return { response: jsonError(HTTP_FORBIDDEN, 'wrong_password', "That password isn't right.") };
}
