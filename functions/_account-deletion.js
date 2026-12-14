// Deleting an account waits 14 days, as Facebook's does. Asking signs the
// account out everywhere, hides the pages it shared, and sets delete_after.
// Signing in before then keeps the account. The reminders Worker's nightly
// run wipes every account whose date has passed.

import { sendAccountDeletedEmail } from './_email.js';
import { isEventHookSet, sendEvent } from './_event-hook.js';
import { DAY_MS } from './_ratelimit.js';
import { writeLog } from './_shared.js';

export const DELETION_GRACE_DAYS = 14;
export const DELETION_GRACE_MS = DELETION_GRACE_DAYS * DAY_MS;
// Accounts wiped per nightly run. Far above what a night needs; it only keeps
// one run inside the Worker's time if many fall due together.
const PURGE_BATCH = 50;

function db(env) {
  return env.lyricalmiracle_db;
}

// The sign-in leftovers go at once, since nobody may sign in as the account
// except by proving it again. The pages and the rest wait for the purge.
export async function scheduleDeletion(env, user, now) {
  const deleteAfter = now + DELETION_GRACE_MS;
  await db(env).batch([
    db(env).prepare(
      'UPDATE users SET delete_after = ?, deletion_cancelled_at = NULL WHERE id = ?'
    ).bind(deleteAfter, user.id),
    db(env).prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    db(env).prepare('DELETE FROM app_tickets WHERE user_id = ?').bind(user.id),
    db(env).prepare('DELETE FROM reset_tokens WHERE user_id = ?').bind(user.id),
    db(env).prepare('DELETE FROM pending_signups WHERE email_normalized = ?')
      .bind(user.email_normalized),
    // The grant is read and revoked first (functions/api/account.js). Signing
    // back in with Apple makes a new one.
    db(env).prepare('DELETE FROM apple_grants WHERE user_id = ?').bind(user.id),
  ]);
  return deleteAfter;
}

function queueHookEvent(context, type, data) {
  if (!isEventHookSet(context.env)) return;
  const onFailed = () => writeLog(context.env, context.request, { userId: null, event: 'event_hook_failed' });
  context.waitUntil(sendEvent(context.env, { type, data }, { onFailed }));
}

export function queueDeletionScheduled(context, userId, deleteAfter) {
  queueHookEvent(context, 'account.deletion_scheduled', { user_id: userId, delete_after: deleteAfter });
}

// A sign-in has no waitUntil of its own, so this send is awaited. It only
// happens on the one sign-in that keeps an account.
async function announceDeletionCancelled(env, request, userId) {
  if (!isEventHookSet(env)) return;
  const onFailed = () => writeLog(env, request, { userId: null, event: 'event_hook_failed' });
  await sendEvent(env, { type: 'account.deletion_cancelled', data: { user_id: userId } }, { onFailed });
}

// Returns how many rows changed. A database not yet migrated (no
// delete_after column) has nothing pending, and sign-in must still work.
async function clearDeleteAfter(env, userId, now) {
  try {
    const kept = await db(env).prepare(
      'UPDATE users SET delete_after = NULL, deletion_cancelled_at = ? ' +
      'WHERE id = ? AND delete_after IS NOT NULL'
    ).bind(now, userId).run();
    return kept.meta.changes;
  } catch (err) {
    console.error('pending deletion not checked', err);
    return 0;
  }
}

// Every sign-in calls this as its session starts: signing in is how a person
// keeps an account they asked to delete. Returns whether one was kept.
export async function cancelPendingDeletion(env, request, userId, now = Date.now()) {
  if (await clearDeleteAfter(env, userId, now) === 0) return false;
  await writeLog(env, request, { userId, event: 'delete_cancelled' });
  await announceDeletionCancelled(env, request, userId);
  return true;
}

// Every row tied to the account. Shares and parked hook messages hold foreign
// keys or page words, so they go before the pages and the user.
function wipeStatements(env, userId) {
  const run = (sql, ...params) => db(env).prepare(sql).bind(...params);
  return [
    run('DELETE FROM sessions WHERE user_id = ?', userId),
    run('DELETE FROM lyric_shares WHERE lyric_id IN (SELECT id FROM lyrics WHERE user_id = ?)', userId),
    run('DELETE FROM lyric_shares WHERE user_id = ? OR email_normalized = ' +
      '(SELECT email_normalized FROM users WHERE id = ?)', userId, userId),
    run('DELETE FROM event_outbox WHERE page_id IN (SELECT id FROM lyrics WHERE user_id = ?)', userId),
    run('DELETE FROM lyrics WHERE user_id = ?', userId),
    run('DELETE FROM logs WHERE user_id = ?', userId),
    run('DELETE FROM activity_days WHERE user_id = ?', userId),
    run('DELETE FROM welcome_answers WHERE user_id = ?', userId),
    run('DELETE FROM identities WHERE user_id = ?', userId),
    run('DELETE FROM apple_grants WHERE user_id = ?', userId),
    run('DELETE FROM app_tickets WHERE user_id = ?', userId),
    run('DELETE FROM reset_tokens WHERE user_id = ?', userId),
    run('DELETE FROM pending_signups WHERE email_normalized = ' +
      '(SELECT email_normalized FROM users WHERE id = ?)', userId),
    run('DELETE FROM user_limits WHERE user_id = ?', userId),
    // A friend who leaves takes the inviter's bonus for them with it, so an
    // account made and deleted again can't farm pages.
    run('DELETE FROM friend_invites WHERE friend_id = ? OR inviter_id = ?', userId, userId),
    run('DELETE FROM invite_codes WHERE user_id = ?', userId),
    run('DELETE FROM reminder_emails WHERE user_id = ?', userId),
    run('DELETE FROM reminder_opt_outs WHERE user_id = ?', userId),
    run('DELETE FROM reminder_holds WHERE user_id = ?', userId),
    run('DELETE FROM first_song_emails WHERE user_id = ?', userId),
    run('DELETE FROM users WHERE id = ?', userId),
  ];
}

export async function findDueDeletions(env, now) {
  const { results } = await db(env).prepare(
    'SELECT id, email FROM users WHERE delete_after <= ? ORDER BY delete_after LIMIT ?'
  ).bind(now, PURGE_BATCH).all();
  return results;
}

async function readOwnedPageIds(env, userId) {
  const { results } = await db(env).prepare('SELECT id FROM lyrics WHERE user_id = ?')
    .bind(userId).all();
  return results.map(row => row.id);
}

// The email goes first, while the address is still known. The hook message
// goes last, so the event hook hears of it only once the rows are gone.
async function purgeAccount(context, account) {
  const { env, request } = context;
  const pageIds = isEventHookSet(env) ? await readOwnedPageIds(env, account.id) : [];
  await sendAccountDeletedEmail(context, { to: account.email });
  await db(env).batch(wipeStatements(env, account.id));
  await writeLog(env, request, { userId: null, event: 'account_purged' });
  if (isEventHookSet(env)) {
    await sendEvent(env, { type: 'account.deleted', data: { user_id: account.id, page_ids: pageIds } });
  }
}

// One account failing must not keep the rest waiting another night.
export async function purgeDueAccounts(context, now = Date.now()) {
  const due = await findDueDeletions(context.env, now);
  let purged = 0;
  for (const account of due) {
    try {
      await purgeAccount(context, account);
      purged += 1;
    } catch (err) {
      console.error('account purge failed', err);
    }
  }
  return { due: due.length, purged };
}
