// The daily activity row (migrations/0018_activity_days.sql): counts only,
// never words, so the site can see whether people come back and what they do
// when they do. Each write is one small upsert and best effort: a failure is
// logged and never fails the page load or the save it rides on.

import { platformOf } from './_shared.js';

// The first line of the sample verse (sample-verse.js), now and before it
// was reworded. A page that still holds one is the sample, not the person's
// own writing.
const SAMPLE_FIRST_LINES = ["(Words in brackets don't count.)", '(This is a sample verse.)'];

// Lines with something on them. The sample verse counts as none.
export function countWrittenLines(body) {
  const text = String(body || '');
  if (SAMPLE_FIRST_LINES.some(line => text.includes(line))) return 0;
  return text.split('\n').filter(line => line.trim() !== '').length;
}

// YYYY-MM-DD in UTC, the day the row is kept under.
export function utcDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function bestEffort(promise) {
  return promise.catch(error => console.error('activity day not written', error));
}

// The page asked who is signed in: this person used LyricLike today.
export function recordOpen(env, request, userId, now) {
  return bestEffort(env.lyricalmiracle_db.prepare(`
    INSERT INTO activity_days (user_id, day, platform, opened) VALUES (?, ?, ?, 1)
    ON CONFLICT (user_id, day, platform) DO UPDATE SET opened = 1
  `).bind(userId, utcDay(now), platformOf(request)).run());
}

// Rhyme lookups the page counted (functions/api/activity.js). A number only.
export function recordLookups(env, request, userId, lookups, now) {
  return bestEffort(env.lyricalmiracle_db.prepare(`
    INSERT INTO activity_days (user_id, day, platform, lookups) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id, day, platform) DO UPDATE SET lookups = lookups + excluded.lookups
  `).bind(userId, utcDay(now), platformOf(request), lookups).run());
}

// A save that landed. Only its line count is kept.
export function recordSave(env, request, { userId, body, isNewPage }, now) {
  return bestEffort(env.lyricalmiracle_db.prepare(`
    INSERT INTO activity_days (user_id, day, platform, saves, new_pages, lines_max)
    VALUES (?, ?, ?, 1, ?, ?)
    ON CONFLICT (user_id, day, platform) DO UPDATE SET
      saves = saves + 1,
      new_pages = new_pages + excluded.new_pages,
      lines_max = MAX(lines_max, excluded.lines_max)
  `).bind(userId, utcDay(now), platformOf(request), isNewPage ? 1 : 0, countWrittenLines(body)).run());
}
