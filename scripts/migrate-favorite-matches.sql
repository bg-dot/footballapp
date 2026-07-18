-- ─────────────────────────────────────────────────────────────────────────────
-- Favorite matches: Letterboxd-style "4 pinned films" for user profiles
-- Run this entire file ONCE in the Supabase SQL editor.
-- Safe to re-run: everything is IF NOT EXISTS / idempotent.
--
-- Lets each user pin up to 4 matches to the top of their profile, mirroring
-- Letterboxd's four-favorite-films showcase. One row per pinned slot
-- (position 1-4); the app replaces a user's full set on every save rather
-- than diffing individual slots, so PK(user_id, position) is the natural
-- shape and UNIQUE(user_id, match_id) stops the same match filling two slots.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_favorite_matches (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id   uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  position   smallint NOT NULL CHECK (position BETWEEN 1 AND 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, position),
  UNIQUE (user_id, match_id)
);

CREATE INDEX IF NOT EXISTS idx_favorite_matches_match_id ON user_favorite_matches (match_id);

ALTER TABLE user_favorite_matches ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'user_favorite_matches' AND policyname = 'favorite_matches: public read'
  ) THEN
    CREATE POLICY "favorite_matches: public read" ON user_favorite_matches FOR SELECT USING (true);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'user_favorite_matches' AND policyname = 'favorite_matches: owner write'
  ) THEN
    CREATE POLICY "favorite_matches: owner write" ON user_favorite_matches
      FOR ALL
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
  END IF;
END $$;
