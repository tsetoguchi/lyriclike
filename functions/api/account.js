// Reading the account and deleting it live apart, so the read every page
// load makes (GET /api/me) stays simple.

import { queueDeletionScheduled, scheduleDeletion } from '../_account-deletion.js';
import { checkCurrentPassword } from '../_accounts.js';
import { isAppleConfigured, revokeRefreshToken } from '../_apple.js';
import { readAppleGrant } from '../_apple-grants.js';
import { sendDeletionScheduledEmail } from '../_email.js';
import { closeRoom, evictFromRoom } from '../_live.js';
import { readJsonBody, runInBackground } from '../_request.js';
import { clearedSessionCookie, requireUser, writeLog } from '../_shared.js';

// An account with a password has to give it again: a session left open on a
// shared computer must not be enough to wipe everything. An account with only
// Google has no password to ask for; the client makes the person type the
// address instead. This check runs even with the password flag off, since the
// password it checks already exists.
async function refuseWithoutPassword(request, env, userId) {
  const row = await env.lyricalmiracle_db.prepare(
    'SELECT password_hash IS NOT NULL AS has_password FROM users WHERE id = ?'
  ).bind(userId).first();
  if (!row || !row.has_password) return null;

  const body = await readJsonBody(request);
  const { response } = await checkCurrentPassword(env, userId, body && body.password);
  return response || null;
}

// The rooms an account's deletion must close (its shared pages) and leave
// (pages shared with it). Read before the delete batch removes the rows.
async function roomsToLeave(env, user) {
  const db = env.lyricalmiracle_db;
  const [owned, joined] = await Promise.all([
    db.prepare('SELECT id FROM lyrics WHERE user_id = ? AND EXISTS ' +
      '(SELECT 1 FROM lyric_shares WHERE lyric_shares.lyric_id = lyrics.id)').bind(user.id).all(),
    db.prepare('SELECT lyric_id AS id FROM lyric_shares WHERE email_normalized = ?')
      .bind(user.email_normalized).all(),
  ]);
  return { owned: owned.results.map(row => row.id), joined: joined.results.map(row => row.id) };
}

// Apple wants the app's grant revoked when the account is deleted, so the app
// leaves the person's Apple ID settings. It goes when deletion is asked for:
// signing back in with Apple in the 14 days makes a new grant. A failure is
// logged and does not stop the deletion.
async function revokeAppleGrant(env, request, userId, { refreshToken, clientId }) {
  if (await revokeRefreshToken(env, refreshToken, clientId)) return;
  await writeLog(env, request, { userId, event: 'apple_revoke_failed' });
}

// Its shared pages close to the people on them until the account is kept or
// gone (functions/_shares.js), so their live rooms close now.
function leaveRooms(context, user, rooms) {
  for (const id of rooms.owned) closeRoom(context, id);
  for (const id of rooms.joined) evictFromRoom(context, id, user.email_normalized);
}

// Asks for the deletion; the nightly run does it 14 days later
// (functions/_account-deletion.js). The answer says when.
export async function onRequestDelete(context) {
  const { request, env } = context;
  const { user, response } = await requireUser(request, env);
  if (response) return response;

  const refused = await refuseWithoutPassword(request, env, user.id);
  if (refused) return refused;

  await writeLog(env, request, { userId: user.id, event: 'delete_account' });

  // Read before the grant row goes.
  const appleGrant = isAppleConfigured(env) ? await readAppleGrant(env, user.id) : null;
  const rooms = await roomsToLeave(env, user);
  const deleteAfter = await scheduleDeletion(env, user, Date.now());
  leaveRooms(context, user, rooms);
  queueDeletionScheduled(context, user.id, deleteAfter);
  context.waitUntil(sendDeletionScheduledEmail(context, { to: user.email, deleteAfter }));
  if (appleGrant) {
    runInBackground(context, 'apple revoke', () => revokeAppleGrant(env, request, user.id, appleGrant));
  }

  const headers = new Headers();
  headers.append('Set-Cookie', clearedSessionCookie(new URL(request.url)));
  return Response.json({ delete_after: deleteAfter }, { headers });
}
