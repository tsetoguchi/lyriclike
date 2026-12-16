-- A photo the person picked themselves on the account page. It wins over the
-- Google photo in avatar_url, which Google sign-in keeps refreshing. Stored
-- as a small square JPEG data URL (the page shrinks it first), so the website
-- and the app can both draw it with no extra request. NULL until they pick one.
ALTER TABLE users ADD COLUMN avatar_upload TEXT;
