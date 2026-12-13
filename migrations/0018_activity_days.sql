-- One row per person per UTC day per platform: whether they opened
-- LyricLike, how many times they saved, how many new pages they made, and
-- the longest page they saved that day, in written lines. Counts only, never
-- words or an IP address. Unlike the account log (90 days), rows stay until
-- the account is deleted, so returns can be counted over months.
CREATE TABLE activity_days (
  user_id    TEXT NOT NULL,
  -- YYYY-MM-DD, in UTC.
  day        TEXT NOT NULL,
  -- web | ios | android, or unknown for visits logged before the account
  -- log noted where they came from.
  platform   TEXT NOT NULL,
  opened     INTEGER NOT NULL DEFAULT 0,
  saves      INTEGER NOT NULL DEFAULT 0,
  new_pages  INTEGER NOT NULL DEFAULT 0,
  lines_max  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, platform)
);

-- The days already in the account log, before it drops them. Those days
-- hold only `opened`: saves were never counted per day before this.
INSERT OR IGNORE INTO activity_days (user_id, day, platform, opened)
SELECT user_id, strftime('%Y-%m-%d', created_at / 1000, 'unixepoch'), COALESCE(platform, 'unknown'), 1
FROM logs
WHERE event = 'app_open' AND user_id IS NOT NULL
GROUP BY user_id, strftime('%Y-%m-%d', created_at / 1000, 'unixepoch'), COALESCE(platform, 'unknown');
