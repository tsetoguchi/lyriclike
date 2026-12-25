-- Whether the iPhone app was downloaded after an App Store ad, as Apple
-- answers it (functions/api/ad-source.js). Asked once per account; the first
-- answer is kept. The ids are Apple's own for our campaign, ad group and
-- search word, never anything about the person. Removed when the account is
-- deleted.
CREATE TABLE ad_sources (
  user_id          TEXT PRIMARY KEY,
  is_from_ad       INTEGER NOT NULL CHECK (is_from_ad IN (0, 1)),
  campaign_id      INTEGER,
  ad_group_id      INTEGER,
  keyword_id       INTEGER,
  -- Click or Impression: they tapped the ad, or only saw it.
  claim_type       TEXT,
  -- Download, Redownload or PreOrder.
  conversion_type  TEXT,
  checked_at       INTEGER NOT NULL
);
