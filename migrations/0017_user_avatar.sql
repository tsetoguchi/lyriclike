-- The photo on the person's Google account, shown in the account button in
-- place of their first letter. A link to Google's copy, refreshed on each
-- Google sign-in. NULL for everyone else: Apple shares no photo, and a
-- password account has none.
ALTER TABLE users ADD COLUMN avatar_url TEXT;
