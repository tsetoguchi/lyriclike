-- How many rhyme lookups the person made that day: the same lookups the
-- page reports to analytics (rhyme-lookup-count.js), sent as one number as
-- the page hides. Never the words looked up.
ALTER TABLE activity_days ADD COLUMN lookups INTEGER NOT NULL DEFAULT 0;
