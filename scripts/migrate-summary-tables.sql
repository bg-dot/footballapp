-- Run in Supabase SQL editor
-- Replaces the read-only views with real tables so the triggers can write to them

-- Drop existing views (they are read-only and can't receive trigger inserts)
DROP VIEW IF EXISTS match_rating_summary CASCADE;
DROP VIEW IF EXISTS match_watch_summary CASCADE;

-- Create as real tables
CREATE TABLE IF NOT EXISTS match_rating_summary (
  match_id      uuid PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  avg_rating    float NOT NULL DEFAULT 0,
  total_ratings integer NOT NULL DEFAULT 0,
  updated_at    timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS match_watch_summary (
  match_id       uuid PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  total_watchers integer NOT NULL DEFAULT 0,
  updated_at     timestamptz DEFAULT now()
);

-- Backfill from existing data
INSERT INTO match_rating_summary (match_id, avg_rating, total_ratings)
SELECT match_id, AVG(rating)::float, COUNT(*)
FROM user_match_ratings
GROUP BY match_id
ON CONFLICT (match_id) DO UPDATE
  SET avg_rating    = EXCLUDED.avg_rating,
      total_ratings = EXCLUDED.total_ratings;

INSERT INTO match_watch_summary (match_id, total_watchers)
SELECT match_id, COUNT(*)
FROM user_match_logs
GROUP BY match_id
ON CONFLICT (match_id) DO UPDATE
  SET total_watchers = EXCLUDED.total_watchers;
