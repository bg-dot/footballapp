-- Run this entire file in the Supabase SQL editor once.
-- It creates the tables needed for user ratings, watch logs, and lists.

-- ─── Individual user ratings ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_match_ratings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  match_id   uuid REFERENCES matches(id)    ON DELETE CASCADE NOT NULL,
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 10),
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, match_id)
);

-- ─── Individual watch logs ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_match_logs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  match_id   uuid REFERENCES matches(id)    ON DELETE CASCADE NOT NULL,
  watched_at timestamptz DEFAULT now(),
  note       text,
  UNIQUE (user_id, match_id)
);

-- ─── Curated lists ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_lists (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name        text NOT NULL,
  description text,
  is_public   boolean DEFAULT true,
  created_at  timestamptz DEFAULT now()
);

-- ─── List entries ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_list_matches (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id  uuid REFERENCES user_lists(id) ON DELETE CASCADE NOT NULL,
  match_id uuid REFERENCES matches(id)    ON DELETE CASCADE NOT NULL,
  added_at timestamptz DEFAULT now(),
  note     text,
  UNIQUE (list_id, match_id)
);

-- ─── Row-level security ───────────────────────────────────────────────────────
ALTER TABLE user_match_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_match_logs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_lists         ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_list_matches  ENABLE ROW LEVEL SECURITY;

-- Policy bodies use the (select auth.uid()) initplan form and are dropped
-- first so this file is safe to re-run: a re-run must neither abort on
-- "policy already exists" nor downgrade the optimized policies that
-- migrate-perf.sql installs.

-- Ratings: anyone can read; only owner can write
DROP POLICY IF EXISTS "ratings: public read" ON user_match_ratings;
CREATE POLICY "ratings: public read"  ON user_match_ratings FOR SELECT USING (true);
DROP POLICY IF EXISTS "ratings: owner write" ON user_match_ratings;
CREATE POLICY "ratings: owner write"  ON user_match_ratings FOR ALL    USING ((select auth.uid()) = user_id);

-- Logs: anyone can read; only owner can write
DROP POLICY IF EXISTS "logs: public read" ON user_match_logs;
CREATE POLICY "logs: public read"     ON user_match_logs    FOR SELECT USING (true);
DROP POLICY IF EXISTS "logs: owner write" ON user_match_logs;
CREATE POLICY "logs: owner write"     ON user_match_logs    FOR ALL    USING ((select auth.uid()) = user_id);

-- Lists: public lists visible to all; owner sees own private lists too
DROP POLICY IF EXISTS "lists: public read" ON user_lists;
CREATE POLICY "lists: public read"    ON user_lists         FOR SELECT USING (is_public = true OR (select auth.uid()) = user_id);
DROP POLICY IF EXISTS "lists: owner write" ON user_lists;
CREATE POLICY "lists: owner write"    ON user_lists         FOR ALL    USING ((select auth.uid()) = user_id);

-- List matches: readable if the parent list is readable; only list owner can write
DROP POLICY IF EXISTS "list_matches: public read" ON user_list_matches;
CREATE POLICY "list_matches: public read"  ON user_list_matches FOR SELECT USING (true);
DROP POLICY IF EXISTS "list_matches: owner write" ON user_list_matches;
CREATE POLICY "list_matches: owner write"  ON user_list_matches FOR ALL    USING (
  (select auth.uid()) = (SELECT user_id FROM user_lists WHERE id = list_id)
);

-- ─── Summary triggers ─────────────────────────────────────────────────────────
-- The refresh_match_rating_summary / refresh_match_watch_summary functions
-- and their triggers are NOT defined here. The canonical definition is
-- supabase/migrations/20260717120000_summary_trigger_definer_fix.sql, with a
-- bootstrap copy in scripts/migrate-perf.sql (run after
-- migrate-summary-tables.sql has created the summary tables). A duplicate
-- here previously drifted from the canonical version and could silently
-- downgrade it when this file was re-run.
