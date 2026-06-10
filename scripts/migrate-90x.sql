-- ─────────────────────────────────────────────────────────────────────────────
-- 90X rebrand extras: "watched at the stadium" flag on match logs
-- Run this ONCE in the Supabase SQL editor (any time, independent of others).
-- Safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE user_match_logs ADD COLUMN IF NOT EXISTS attended boolean NOT NULL DEFAULT false;

-- For "X fans were at the stadium" counts on match pages
CREATE INDEX IF NOT EXISTS idx_logs_match_attended
  ON user_match_logs (match_id) WHERE attended = true;
