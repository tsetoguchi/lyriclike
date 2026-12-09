-- The "write your first line" email: one email, ever, two days after sign-up,
-- to an account that has a page but no real writing on it and hasn't come
-- back. One row per account it went to, or was held back from (held = 1, the
-- same one-in-five holdout as the song reminder), so the two groups can be
-- compared on how many came back.
CREATE TABLE first_song_emails (
  user_id   TEXT PRIMARY KEY,
  lyric_id  TEXT NOT NULL,
  sent_at   INTEGER NOT NULL,
  held      INTEGER NOT NULL DEFAULT 0
);
