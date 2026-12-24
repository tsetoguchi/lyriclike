// Sends parked event hook messages again. Page loads call this, since a Pages
// project has no timer of its own.

import { isDelivered, postEvent } from './_event-hook.js';
import { retryDelay } from './_event-outbox.js';

// About one to two days of tries, then the message is dropped.
export const MAX_ATTEMPTS = 15;
export const SWEEP_BATCH = 10;
// A claimed row is hidden from other sweeps this long.
const CLAIM_MS = 60 * 1000;

// Claims due rows in one statement, so two sweeps never get the same row,
// and counts the try now, so a sweep cut short still uses one up. A page's
// row waits for the page's older ones, so its messages arrive in order.
export async function claimDueEvents(db, now) {
  const { results } = await db.prepare(`
    UPDATE event_outbox SET attempts = attempts + 1, next_attempt_at = ?
    WHERE id IN (
      SELECT id FROM event_outbox AS due
      WHERE next_attempt_at <= ? AND NOT EXISTS (
        SELECT 1 FROM event_outbox AS older
        WHERE older.page_id = due.page_id AND older.next_attempt_at > ?
          AND (older.created_at, older.rowid) < (due.created_at, due.rowid)
      )
      ORDER BY created_at, rowid LIMIT ?
    )
    RETURNING id, page_id, body, attempts, created_at, rowid AS place
  `).bind(now + CLAIM_MS, now, now, SWEEP_BATCH).all();
  return results.sort((a, b) => a.created_at - b.created_at || a.place - b.place);
}

async function reportDropped(onDropped) {
  try {
    if (onDropped) await onDropped();
  } catch {
    console.error('event hook drop not logged');
  }
}

// Returns whether the row is done with: delivered, or dropped for good.
async function settle(env, row, status, { now, random, onDropped }) {
  const db = env.lyricalmiracle_db;
  if (isDelivered(status)) {
    await db.prepare('DELETE FROM event_outbox WHERE id = ?').bind(row.id).run();
    return true;
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    await db.prepare('DELETE FROM event_outbox WHERE id = ?').bind(row.id).run();
    console.error('event hook message dropped', row.attempts);
    await reportDropped(onDropped);
    return true;
  }
  await db.prepare('UPDATE event_outbox SET next_attempt_at = ? WHERE id = ?')
    .bind(now + retryDelay(row.attempts, random), row.id).run();
  return false;
}

async function resend(env, row, options) {
  const status = await postEvent(env, row.body);
  return settle(env, row, status, options);
}

// One page's rows go one at a time, oldest first: handled together, they
// would each miss what the others changed. After a miss the rest wait too,
// and their claim runs out for a later sweep.
async function resendInOrder(env, rows, options) {
  for (const row of rows) {
    if (!await resend(env, row, options)) return;
  }
}

function groupByPage(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.page_id ?? `row:${row.id}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()];
}

// Never throws: it runs after a page load and must not touch it. The pages go
// out side by side, since one after another could run past waitUntil's time,
// and each is waited for even when another fails, so none is cut short.
export async function sendParkedEvents(env, { now = Date.now, random = Math.random, onDropped } = {}) {
  try {
    const startedAt = now();
    const rows = await claimDueEvents(env.lyricalmiracle_db, startedAt);
    const options = { now: startedAt, random, onDropped };
    const settled = await Promise.allSettled(
      groupByPage(rows).map(group => resendInOrder(env, group, options)));
    const failures = settled.filter(result => result.status === 'rejected').length;
    if (failures) console.error('event hook resends not settled', failures);
  } catch (err) {
    console.error('event hook resend failed', err && err.message);
  }
}
