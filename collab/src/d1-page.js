// The room's D1 queries. D1 stays the source of truth: the room reads the
// page from it, writes the text back with compare-and-set, and re-checks
// who may still be on the page.

export function readPage(db, lyricId) {
  return db.prepare('SELECT body, title, revision, updated_at, user_id FROM lyrics WHERE id = ?').bind(lyricId).first();
}

// Lands only if nobody saved (revision) or renamed (title: PATCH does not
// move the revision) since the room's last write. Never a blind write.
export async function writePage(db, lyricId, { body, title, now, baseRevision, baseTitle }) {
  const row = await db.prepare(`
    UPDATE lyrics SET body = ?, title = ?, updated_at = ?, revision = revision + 1
    WHERE id = ? AND revision = ? AND title = ?
    RETURNING revision
  `).bind(body, title, now, lyricId, baseRevision, baseTitle).first();
  return row ? row.revision : null;
}

async function readValidSessions(db, sessionIds, now) {
  if (!sessionIds.length) return new Set();
  const placeholders = sessionIds.map(() => '?').join(', ');
  const { results } = await db.prepare(
    `SELECT id FROM sessions WHERE expires_at > ? AND id IN (${placeholders})`
  ).bind(now, ...sessionIds).all();
  return new Set(results.map(row => row.id));
}

// The owner's email and every shared email: the same people CAN_OPEN lets in.
// Nobody, while the owner's account waits to be deleted.
async function readAllowedEmails(db, lyricId) {
  const { results } = await db.prepare(`
    SELECT users.email_normalized AS email FROM lyrics JOIN users ON users.id = lyrics.user_id
    WHERE lyrics.id = ? AND users.delete_after IS NULL
    UNION SELECT lyric_shares.email_normalized AS email FROM lyric_shares
    JOIN lyrics ON lyrics.id = lyric_shares.lyric_id JOIN users ON users.id = lyrics.user_id
    WHERE lyric_shares.lyric_id = ? AND users.delete_after IS NULL
  `).bind(lyricId, lyricId).all();
  return new Set(results.map(row => row.email));
}

export async function readAccess(db, lyricId, sessionIds, now) {
  const [validSessions, allowedEmails] = await Promise.all([
    readValidSessions(db, sessionIds, now),
    readAllowedEmails(db, lyricId),
  ]);
  return { validSessions, allowedEmails };
}

// Everyone on the page in the order they joined it, the owner first. The
// order decides who gets which colour.
export async function readPeopleInOrder(db, lyricId) {
  const { results } = await db.prepare(`
    SELECT users.email_normalized AS email, 0 AS is_guest, 0 AS joined_at
    FROM lyrics JOIN users ON users.id = lyrics.user_id WHERE lyrics.id = ?
    UNION ALL SELECT email_normalized, 1, created_at FROM lyric_shares WHERE lyric_id = ?
    ORDER BY is_guest, joined_at, email
  `).bind(lyricId, lyricId).all();
  return results.map(row => row.email);
}

// One row in the same logs table the Pages site writes to, so the growth
// numbers all come from one place. No ip: the room never sees one.
export async function writeEvent(db, userId, event, now) {
  await db.prepare(
    'INSERT INTO logs (id, user_id, event, ip, created_at) VALUES (?, ?, ?, NULL, ?)'
  ).bind(crypto.randomUUID(), userId, event, now).run();
}
