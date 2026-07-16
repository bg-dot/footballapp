-- ─────────────────────────────────────────────────────────────────────────────
-- Social features & score predictions
-- Run this entire file ONCE in the Supabase SQL editor (after migrate-hardening.sql).
-- Safe to re-run: everything is IF NOT EXISTS / idempotent.
-- ─────────────────────────────────────────────────────────────────────────────


-- ═══ 1. Comment likes ════════════════════════════════════════════════════════
-- comments.likes_count is write-protected for clients; this table is the
-- source of truth and a SECURITY DEFINER trigger keeps the counter in sync.

CREATE TABLE IF NOT EXISTS comment_likes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users(id)    ON DELETE CASCADE NOT NULL,
  comment_id uuid REFERENCES comments(id) ON DELETE CASCADE NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, comment_id)
);

ALTER TABLE comment_likes ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'comment_likes' AND policyname = 'comment_likes: public read') THEN
    CREATE POLICY "comment_likes: public read" ON comment_likes FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'comment_likes' AND policyname = 'comment_likes: owner insert') THEN
    CREATE POLICY "comment_likes: owner insert" ON comment_likes FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'comment_likes' AND policyname = 'comment_likes: owner delete') THEN
    CREATE POLICY "comment_likes: owner delete" ON comment_likes FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment ON comment_likes (comment_id);

-- SECURITY DEFINER so the counter update bypasses the column privilege
-- REVOKE that protects likes_count from direct client writes
CREATE OR REPLACE FUNCTION refresh_comment_likes_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  target_comment_id uuid;
BEGIN
  target_comment_id := COALESCE(NEW.comment_id, OLD.comment_id);
  UPDATE comments
  SET likes_count = (SELECT COUNT(*) FROM comment_likes WHERE comment_id = target_comment_id)
  WHERE id = target_comment_id;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION refresh_comment_likes_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_comment_likes_count ON comment_likes;
CREATE TRIGGER trg_comment_likes_count
AFTER INSERT OR DELETE ON comment_likes
FOR EACH ROW EXECUTE FUNCTION refresh_comment_likes_count();


-- ═══ 2. Avatar uploads from clients (mobile) ═════════════════════════════════
-- Users may use the Storage API only inside their own folder of the public
-- avatars bucket. Public object URLs remain readable without a SELECT policy.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars: own folder select') THEN
    CREATE POLICY "avatars: own folder select" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars: own folder insert') THEN
    CREATE POLICY "avatars: own folder insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars: own folder update') THEN
    CREATE POLICY "avatars: own folder update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
      WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars: own folder delete') THEN
    CREATE POLICY "avatars: own folder delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
  END IF;
END $$;


-- ═══ 3. Score predictions (Poisson model) ════════════════════════════════════

ALTER TABLE match_predictions ADD COLUMN IF NOT EXISTS expected_home_goals numeric;
ALTER TABLE match_predictions ADD COLUMN IF NOT EXISTS expected_away_goals numeric;
ALTER TABLE match_predictions ADD COLUMN IF NOT EXISTS likely_home_score   smallint;
ALTER TABLE match_predictions ADD COLUMN IF NOT EXISTS likely_away_score   smallint;
ALTER TABLE match_predictions ADD COLUMN IF NOT EXISTS score_prob          numeric;


-- ═══ 4. Indexes for the activity feed ════════════════════════════════════════

CREATE INDEX IF NOT EXISTS idx_logs_user_watched      ON user_match_logs    (user_id, watched_at DESC);
CREATE INDEX IF NOT EXISTS idx_ratings_user_created   ON user_match_ratings (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_created       ON comments           (created_at DESC);
