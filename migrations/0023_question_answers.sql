-- One-time question asked of a writer, once per person, ever: by email
-- (status emailed) or by an in-app card (closed when the X is tapped,
-- answered on Send). The server picks the question: drafts (going back to
-- an earlier draft) or replace (what they'd use instead). The answer text
-- is not kept here; Send emails it to the owner. A row means "asked", so
-- the card never shows again. Removed when the account is deleted.
CREATE TABLE question_answers (
  user_id     TEXT PRIMARY KEY,
  question    TEXT NOT NULL CHECK (question IN ('drafts', 'replace')),
  status      TEXT NOT NULL CHECK (status IN ('emailed', 'closed', 'answered')),
  updated_at  INTEGER NOT NULL
);
