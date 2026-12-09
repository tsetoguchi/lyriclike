// The "your song is waiting" email. Once a day, every account whose latest
// page was last saved 3 days ago, with real writing on it and no visit since,
// gets one short email naming the song. Nobody gets more than one every 14
// days, and anyone can turn them off.
//
// One in five of the people who are due get no email, so the ones who do can
// be compared with them. Which ones is fixed by a hash of the account id.

import { sendFirstSongEmail, sendReminderEmail } from './_email.js';
import { DAY_MS } from './_ratelimit.js';
import { sha256Hex } from './_shared.js';

const HOUR_MS = 60 * 60 * 1000;
// The job runs once a day, so a 24-hour window catches each page once.
// The first-song email goes to accounts made 2 to 3 days ago, so each
// account is looked at on one run only.
const FIRST_SONG_FROM_MS = 48 * HOUR_MS;
const FIRST_SONG_UNTIL_MS = 72 * HOUR_MS;
// Accounts made before the first-song email existed (its first run was
// 2026-12-10 01:00 UTC, which looked at accounts made from 2026-12-07 01:00)
// had no window, so any of them that fit the rest of the rules get it once
// too. The reminder pool's daily cap spreads them over a few runs.
const FIRST_SONG_CATCH_UP_BEFORE = Date.UTC(2026, 11, 8, 1);
const IDLE_FROM_MS = 72 * HOUR_MS;
const IDLE_UNTIL_MS = 96 * HOUR_MS;
const RESEND_GAP_MS = 14 * DAY_MS;
// No reminder in an account's first day.
const NEW_ACCOUNT_MS = DAY_MS;
const MIN_WRITTEN_LINES = 4;
// The first line of the sample verse (sample-verse.js), now and before it
// was reworded. A page that still holds one is the sample, not the
// person's own song.
const SAMPLE_FIRST_LINES = ["(Words in brackets don't count.)", '(This is a sample verse.)'];
const APP_OPEN = 'app_open';
// The holdout: accounts whose hash lands in the first 20 of 100 buckets.
const HOLDOUT_PERCENT = 20;
const HOLDOUT_SALT = 'reminder-holdout:';
const BUCKET_COUNT = 100;
const BUCKET_HEX_DIGITS = 8;

// Each account's most recently saved page, when that save falls in the
// window and the account has not opened the app since.
const DUE_SQL = `
  SELECT u.id AS user_id, u.email, l.id AS lyric_id, l.title, l.body
  FROM users u
  JOIN lyrics l ON l.id = (
    SELECT id FROM lyrics WHERE user_id = u.id ORDER BY updated_at DESC LIMIT 1
  )
  WHERE u.created_at < ?
    AND l.updated_at BETWEEN ? AND ?
    AND NOT EXISTS (SELECT 1 FROM reminder_opt_outs o WHERE o.user_id = u.id)
    AND NOT EXISTS (
      SELECT 1 FROM reminder_emails r WHERE r.user_id = u.id AND r.sent_at > ?
    )
    AND NOT EXISTS (
      SELECT 1 FROM reminder_holds h WHERE h.user_id = u.id AND h.held_at > ?
    )
    AND NOT EXISTS (
      SELECT 1 FROM first_song_emails f
      WHERE f.user_id = u.id AND f.held = 0 AND f.sent_at > ?
    )
    AND NOT EXISTS (
      SELECT 1 FROM logs g
      WHERE g.user_id = u.id AND g.event = ? AND g.created_at > l.updated_at
    )
`;

export function hasRealWriting(body) {
  const text = String(body || '');
  if (SAMPLE_FIRST_LINES.some(line => text.includes(line))) return false;
  const lines = text.split('\n').filter(line => line.trim() !== '');
  return lines.length >= MIN_WRITTEN_LINES;
}

export async function findDueReminders(env, now) {
  const { results } = await env.lyricalmiracle_db.prepare(DUE_SQL).bind(
    now - NEW_ACCOUNT_MS, now - IDLE_UNTIL_MS, now - IDLE_FROM_MS, now - RESEND_GAP_MS,
    now - RESEND_GAP_MS, now - RESEND_GAP_MS, APP_OPEN,
  ).all();
  return results.filter(row => hasRealWriting(row.body));
}

// The same account always lands in the same group.
export async function isHeldOut(userId) {
  const hex = await sha256Hex(HOLDOUT_SALT + userId);
  return parseInt(hex.slice(0, BUCKET_HEX_DIGITS), 16) % BUCKET_COUNT < HOLDOUT_PERCENT;
}

function recordHold(env, { user_id: userId, lyric_id: lyricId }, now) {
  return env.lyricalmiracle_db.prepare(`
    INSERT INTO reminder_holds (user_id, lyric_id, held_at) VALUES (?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET lyric_id = excluded.lyric_id, held_at = excluded.held_at
  `).bind(userId, lyricId, now).run();
}

function recordReminder(env, { user_id: userId, lyric_id: lyricId }, now) {
  return env.lyricalmiracle_db.prepare(`
    INSERT INTO reminder_emails (user_id, lyric_id, sent_at) VALUES (?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET lyric_id = excluded.lyric_id, sent_at = excluded.sent_at
  `).bind(userId, lyricId, now).run();
}

// Sends one at a time and stops once the day's reminder pool is full.
// Returns how many were due, how many went out and how many were held back.
export async function sendDueReminders(context, now = Date.now()) {
  const due = await findDueReminders(context.env, now);
  let sent = 0;
  let held = 0;
  for (const row of due) {
    if (await isHeldOut(row.user_id)) {
      await recordHold(context.env, row, now);
      held += 1;
      continue;
    }
    const result = await sendReminderEmail(context, {
      to: row.email, title: row.title, lyricId: row.lyric_id, userId: row.user_id,
    });
    if (result.isPoolFull) break;
    if (!result.sent) continue;
    await recordReminder(context.env, row, now);
    sent += 1;
  }
  return { due: due.length, sent, held };
}

// ── The "write your first line" email ──
//
// Two days after sign-up, an account with no real writing on any page, that
// hasn't opened the app on any day after the one it signed up on, gets one
// email, ever. A page saved on a later day counts as coming back too: visits
// were only logged from 2026-10-30. It links to its newest page. An account
// with no page yet gets an empty one made for it just before the email goes,
// so the link has a page to open. The same one in five as above is held back
// instead (and gets no page).
const FIRST_SONG_DUE_SQL = `
  SELECT u.id AS user_id, u.email, l.id AS lyric_id
  FROM users u
  LEFT JOIN lyrics l ON l.id = (
    SELECT id FROM lyrics WHERE user_id = u.id ORDER BY updated_at DESC LIMIT 1
  )
  WHERE (u.created_at BETWEEN ? AND ? OR u.created_at < ?)
    AND NOT EXISTS (SELECT 1 FROM reminder_opt_outs o WHERE o.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM first_song_emails f WHERE f.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM reminder_emails r WHERE r.user_id = u.id)
    AND NOT EXISTS (
      SELECT 1 FROM logs g
      WHERE g.user_id = u.id AND g.event = ?
        AND date(g.created_at / 1000, 'unixepoch') <> date(u.created_at / 1000, 'unixepoch')
    )
    AND NOT EXISTS (
      SELECT 1 FROM lyrics y
      WHERE y.user_id = u.id
        AND date(y.updated_at / 1000, 'unixepoch') > date(u.created_at / 1000, 'unixepoch')
    )
`;

async function hasAnyRealWriting(env, userId) {
  const { results } = await env.lyricalmiracle_db.prepare(
    'SELECT body FROM lyrics WHERE user_id = ?'
  ).bind(userId).all();
  return results.some(row => hasRealWriting(row.body));
}

export async function findDueFirstSongs(env, now) {
  const { results } = await env.lyricalmiracle_db.prepare(FIRST_SONG_DUE_SQL).bind(
    now - FIRST_SONG_UNTIL_MS, now - FIRST_SONG_FROM_MS, FIRST_SONG_CATCH_UP_BEFORE, APP_OPEN,
  ).all();
  const due = [];
  for (const row of results) {
    if (!(await hasAnyRealWriting(env, row.user_id))) due.push(row);
  }
  return due;
}

// lyric_id is '' for a held-back account that had no page.
function recordFirstSong(env, { user_id: userId, lyric_id: lyricId }, now, isHeld) {
  return env.lyricalmiracle_db.prepare(`
    INSERT INTO first_song_emails (user_id, lyric_id, sent_at, held) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id) DO NOTHING
  `).bind(userId, lyricId || '', now, isHeld ? 1 : 0).run();
}

// A plain empty page, the same row the app saves for a new page. It skips
// what a page made in the app also does (an invite reward, version history):
// nothing is written on it yet, and the person didn't make it.
async function makeEmptyPage(env, userId, now) {
  const id = crypto.randomUUID();
  await env.lyricalmiracle_db.prepare(`
    INSERT INTO lyrics (id, user_id, title, body, revision, updated_at, created_at)
    VALUES (?, ?, 'Untitled', '', 0, ?, ?)
  `).bind(id, userId, now, now).run();
  return id;
}

function removePage(env, id) {
  return env.lyricalmiracle_db.prepare('DELETE FROM lyrics WHERE id = ?').bind(id).run();
}

// Like sendDueReminders: one at a time, stopping once the shared reminder
// pool is full.
export async function sendDueFirstSongs(context, now = Date.now()) {
  const due = await findDueFirstSongs(context.env, now);
  let sent = 0;
  let held = 0;
  for (const row of due) {
    if (await isHeldOut(row.user_id)) {
      await recordFirstSong(context.env, row, now, true);
      held += 1;
      continue;
    }
    const madePage = row.lyric_id ? null : await makeEmptyPage(context.env, row.user_id, now);
    const lyricId = row.lyric_id || madePage;
    const result = await sendFirstSongEmail(context, {
      to: row.email, lyricId, userId: row.user_id,
    });
    // Mail that didn't go leaves no page behind, so a later run starts clean.
    if (!result.sent && madePage) await removePage(context.env, madePage);
    if (result.isPoolFull) break;
    if (!result.sent) continue;
    await recordFirstSong(context.env, { ...row, lyric_id: lyricId }, now, false);
    sent += 1;
  }
  return { due: due.length, sent, held };
}

export function setRemindersOn(env, userId, isOn, now = Date.now()) {
  const statement = isOn
    ? env.lyricalmiracle_db.prepare('DELETE FROM reminder_opt_outs WHERE user_id = ?').bind(userId)
    : env.lyricalmiracle_db.prepare(
      'INSERT INTO reminder_opt_outs (user_id, created_at) VALUES (?, ?) ON CONFLICT DO NOTHING'
    ).bind(userId, now);
  return statement.run();
}
