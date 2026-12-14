-- Deleting an account waits 14 days (functions/_account-deletion.js).
-- delete_after is when the nightly run wipes the account; signing in before
-- then clears it. deletion_cancelled_at is when a sign-in last cleared it, so
-- the page can say once that the account is staying.
ALTER TABLE users ADD COLUMN delete_after INTEGER;
ALTER TABLE users ADD COLUMN deletion_cancelled_at INTEGER;
CREATE INDEX users_delete_after ON users(delete_after) WHERE delete_after IS NOT NULL;
