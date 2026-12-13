-- The answer to "What brings you to LyricLike?", asked once in an account's
-- first week (welcome-question.js): one_song, often, trying, rhymes, or
-- skipped. Kept until the account is deleted, so whether people come back
-- can be read against why they came.
CREATE TABLE welcome_answers (
  user_id      TEXT PRIMARY KEY,
  answer       TEXT NOT NULL,
  answered_at  INTEGER NOT NULL
);
