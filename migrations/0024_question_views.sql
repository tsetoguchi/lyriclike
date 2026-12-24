-- Each writer the in-app question card (question-card.js) has opened for,
-- which question it showed, and how many times: it opens again on a later
-- visit until it is closed or answered. Kept apart from question_answers,
-- where a row means "never ask again". Removed when the account is deleted.
CREATE TABLE question_views (
  user_id         TEXT PRIMARY KEY,
  question        TEXT NOT NULL CHECK (question IN ('drafts', 'replace')),
  views           INTEGER NOT NULL DEFAULT 1,
  first_shown_at  INTEGER NOT NULL,
  last_shown_at   INTEGER NOT NULL
);
