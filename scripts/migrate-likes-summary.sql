-- ─────────────────────────────────────────────────────────────────────────────
-- Match like counts: trigger-maintained summary table
-- Run this entire file ONCE in the Supabase SQL editor.
-- Safe to re-run: everything is IF NOT EXISTS / CREATE OR REPLACE.
--
-- user_match_likes exists (migrate-watchlist-likes.sql) but had no aggregate —
-- the match page counts likes with a per-match `count: exact` query, which is
-- fine for one match but not for a 30-card poster grid. This parallels the
-- match_watch_summary pattern in migrate.sql so grid cards can join one
-- summary row per match instead of issuing N count queries.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS match_like_summary (
  match_id    uuid PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  total_likes int NOT NULL DEFAULT 0
);

ALTER TABLE match_like_summary ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'match_like_summary' AND policyname = 'like_summary: public read'
  ) THEN
    CREATE POLICY "like_summary: public read" ON match_like_summary FOR SELECT USING (true);
  END IF;
END $$;

-- Only the SECURITY DEFINER trigger below may write.
REVOKE INSERT, UPDATE, DELETE ON match_like_summary FROM anon, authenticated;

CREATE OR REPLACE FUNCTION refresh_match_like_summary()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  target_match_id uuid;
BEGIN
  target_match_id := COALESCE(NEW.match_id, OLD.match_id);
  INSERT INTO match_like_summary (match_id, total_likes)
  VALUES (
    target_match_id,
    (SELECT COUNT(*) FROM user_match_likes WHERE match_id = target_match_id)
  )
  ON CONFLICT (match_id) DO UPDATE
    SET total_likes = EXCLUDED.total_likes;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_like_summary ON user_match_likes;
CREATE TRIGGER trg_like_summary
AFTER INSERT OR DELETE ON user_match_likes
FOR EACH ROW EXECUTE FUNCTION refresh_match_like_summary();

-- Backfill existing likes once (idempotent — recomputes from source of truth).
INSERT INTO match_like_summary (match_id, total_likes)
SELECT match_id, COUNT(*)
FROM user_match_likes
GROUP BY match_id
ON CONFLICT (match_id) DO UPDATE
  SET total_likes = EXCLUDED.total_likes;
