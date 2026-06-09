-- ─────────────────────────────────────────────────────────────────────────────
-- Security & scalability hardening
-- Run this entire file ONCE in the Supabase SQL editor.
-- Safe to re-run: everything is IF NOT EXISTS / idempotent.
--
-- NOTE: the unique-username index below will fail if you already have
-- duplicate usernames (case-insensitive). Find them first with:
--   SELECT lower(username), count(*) FROM users GROUP BY 1 HAVING count(*) > 1;
-- ─────────────────────────────────────────────────────────────────────────────


-- ═══ 1. Input limits enforced at the database level ══════════════════════════
-- The anon key is public, so anyone can write through PostgREST directly,
-- bypassing the API routes. Length limits must live in the database.
-- NOT VALID = applies to new rows only, so existing data never blocks the run.

DO $$ BEGIN
  ALTER TABLE comments ADD CONSTRAINT comments_body_length
    CHECK (char_length(body) BETWEEN 1 AND 2000) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT users_bio_length
    CHECK (bio IS NULL OR char_length(bio) <= 200) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT users_username_format
    CHECK (username ~ '^[a-zA-Z0-9_]{2,30}$') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE user_lists ADD CONSTRAINT user_lists_name_length
    CHECK (char_length(name) BETWEEN 1 AND 100) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE user_lists ADD CONSTRAINT user_lists_description_length
    CHECK (description IS NULL OR char_length(description) <= 500) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE user_list_matches ADD CONSTRAINT user_list_matches_note_length
    CHECK (note IS NULL OR char_length(note) <= 500) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE user_match_logs ADD CONSTRAINT user_match_logs_note_length
    CHECK (note IS NULL OR char_length(note) <= 500) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- No following yourself (the API blocks it, but direct PostgREST calls don't)
DO $$ BEGIN
  ALTER TABLE user_follows ADD CONSTRAINT user_follows_no_self
    CHECK (follower_id <> following_id) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Usernames unique regardless of case ("Burak" and "burak" = same name).
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_key
  ON users (lower(username));


-- ═══ 2. likes_count can only be set by the server ════════════════════════════
-- Without this, a user could insert a comment with likes_count = 999999
-- straight through PostgREST. Column privileges are enforced before RLS.

ALTER TABLE comments ALTER COLUMN likes_count SET DEFAULT 0;
REVOKE INSERT (likes_count), UPDATE (likes_count) ON comments FROM anon, authenticated;


-- ═══ 3. Defensive RLS for users & comments ═══════════════════════════════════
-- These tables were created outside the repo migrations; make sure they are
-- locked down. Policies are additive (OR), so this never loosens an existing
-- stricter setup — it only guarantees a floor.

ALTER TABLE users    ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'users' AND policyname = 'users: public read') THEN
    CREATE POLICY "users: public read" ON users FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'users' AND policyname = 'users: insert own row') THEN
    CREATE POLICY "users: insert own row" ON users FOR INSERT WITH CHECK (auth.uid() = id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'users' AND policyname = 'users: update own row') THEN
    CREATE POLICY "users: update own row" ON users FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'comments' AND policyname = 'comments: public read') THEN
    CREATE POLICY "comments: public read" ON comments FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'comments' AND policyname = 'comments: insert own') THEN
    CREATE POLICY "comments: insert own" ON comments FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'comments' AND policyname = 'comments: delete own') THEN
    CREATE POLICY "comments: delete own" ON comments FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;


-- ═══ 4. Indexes for the hot query paths ══════════════════════════════════════
-- Postgres does NOT index foreign keys automatically; every one of these
-- matches a query the app runs on page views.

CREATE INDEX IF NOT EXISTS idx_matches_kickoff_at      ON matches (kickoff_at DESC);
CREATE INDEX IF NOT EXISTS idx_matches_season_id       ON matches (season_id);
CREATE INDEX IF NOT EXISTS idx_matches_status_kickoff  ON matches (status, kickoff_at DESC);
CREATE INDEX IF NOT EXISTS idx_matches_home_team       ON matches (home_team_id);
CREATE INDEX IF NOT EXISTS idx_matches_away_team       ON matches (away_team_id);

CREATE INDEX IF NOT EXISTS idx_comments_match_parent   ON comments (match_id, parent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_user           ON comments (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_follows_following       ON user_follows (following_id, created_at DESC);

-- match_id lookups: like counts, watch counts, the summary triggers
CREATE INDEX IF NOT EXISTS idx_logs_match              ON user_match_logs (match_id);
CREATE INDEX IF NOT EXISTS idx_ratings_match           ON user_match_ratings (match_id);
CREATE INDEX IF NOT EXISTS idx_likes_match             ON user_match_likes (match_id);
CREATE INDEX IF NOT EXISTS idx_likes_user              ON user_match_likes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_watchlist_user          ON user_match_watchlist (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lists_public_created    ON user_lists (created_at DESC) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_users_created           ON users (created_at DESC);

-- Fast ILIKE '%...%' team search (the search page and /api/search-matches)
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_teams_name_trgm         ON teams USING gin (name gin_trgm_ops);


-- ═══ 5. Aggregate views: count in the database, not in JavaScript ════════════
-- Replaces the "fetch every row, count in JS" pattern on the members, lists
-- and match detail pages. security_invoker keeps RLS semantics.

CREATE OR REPLACE VIEW user_log_counts
  WITH (security_invoker = on) AS
  SELECT user_id, COUNT(*)::int AS log_count
  FROM user_match_logs
  GROUP BY user_id;

CREATE OR REPLACE VIEW list_match_counts
  WITH (security_invoker = on) AS
  SELECT list_id, COUNT(*)::int AS match_count
  FROM user_list_matches
  GROUP BY list_id;

-- Star distribution (ratings are stored 2-10 = 1-5 stars)
CREATE OR REPLACE VIEW match_rating_distribution
  WITH (security_invoker = on) AS
  SELECT match_id, ROUND(rating / 2.0)::int AS stars, COUNT(*)::int AS total
  FROM user_match_ratings
  GROUP BY match_id, ROUND(rating / 2.0)::int;

GRANT SELECT ON user_log_counts, list_match_counts, match_rating_distribution
  TO anon, authenticated;
