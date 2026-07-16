-- ─────────────────────────────────────────────────────────────────────────────
-- Takes: X-style short posts (not tied to logging a match)
-- Run this entire file ONCE in the Supabase SQL editor (after the previous
-- migrations — it extends the notifications table from
-- migrate-daily-notifications.sql).
-- Safe to re-run: everything is IF NOT EXISTS / idempotent.
--
-- Comments are strictly match-bound (add-comment 400s without match_id), so
-- match-day banter has no home. Posts are standalone: optional match tag,
-- one level of replies (same rule the comments API enforces), trigger-
-- maintained likes_count, and the same RLS/hardening template as comments.
-- ─────────────────────────────────────────────────────────────────────────────

-- ═══ 1. Tables ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS posts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES users(id)   ON DELETE CASCADE NOT NULL,
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 280),
  match_id    uuid REFERENCES matches(id) ON DELETE SET NULL,  -- optional match tag
  parent_id   uuid REFERENCES posts(id)   ON DELETE CASCADE,   -- one-level replies
  likes_count int  NOT NULL DEFAULT 0,
  created_at  timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS post_likes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  post_id    uuid REFERENCES posts(id) ON DELETE CASCADE NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, post_id)
);

-- ═══ 2. RLS: public read, owner insert/delete ═══════════════════════════════

ALTER TABLE posts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_likes ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'posts' AND policyname = 'posts: public read') THEN
    CREATE POLICY "posts: public read" ON posts FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'posts' AND policyname = 'posts: owner insert') THEN
    CREATE POLICY "posts: owner insert" ON posts FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'posts' AND policyname = 'posts: owner delete') THEN
    CREATE POLICY "posts: owner delete" ON posts FOR DELETE USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'post_likes' AND policyname = 'post_likes: public read') THEN
    CREATE POLICY "post_likes: public read" ON post_likes FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'post_likes' AND policyname = 'post_likes: owner insert') THEN
    CREATE POLICY "post_likes: owner insert" ON post_likes FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'post_likes' AND policyname = 'post_likes: owner delete') THEN
    CREATE POLICY "post_likes: owner delete" ON post_likes FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

-- likes_count is server-managed only (same idiom as comments.likes_count).
REVOKE INSERT (likes_count), UPDATE (likes_count) ON posts FROM anon, authenticated;

-- ═══ 3. Indexes ══════════════════════════════════════════════════════════════

CREATE INDEX IF NOT EXISTS idx_posts_user     ON posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_created  ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_parent   ON posts (parent_id, created_at) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_posts_match    ON posts (match_id) WHERE match_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_post_likes_post ON post_likes (post_id);

-- ═══ 4. Trigger: keep posts.likes_count in sync ═════════════════════════════

CREATE OR REPLACE FUNCTION refresh_post_likes_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  target_post_id uuid;
BEGIN
  target_post_id := COALESCE(NEW.post_id, OLD.post_id);
  UPDATE posts
  SET likes_count = (SELECT COUNT(*) FROM post_likes WHERE post_id = target_post_id)
  WHERE id = target_post_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_post_likes_count ON post_likes;
CREATE TRIGGER trg_post_likes_count
AFTER INSERT OR DELETE ON post_likes
FOR EACH ROW EXECUTE FUNCTION refresh_post_likes_count();

-- ═══ 5. Notifications: post_like + post_reply ═══════════════════════════════

-- Extend the type CHECK (Postgres auto-named the inline constraint from
-- migrate-daily-notifications.sql `notifications_type_check`)
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('follow', 'reply', 'comment_like', 'post_like', 'post_reply'));

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS post_id uuid REFERENCES posts(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION notify_on_post_like()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  post_author uuid;
BEGIN
  SELECT user_id INTO post_author FROM posts WHERE id = NEW.post_id;
  IF post_author IS NOT NULL AND post_author <> NEW.user_id THEN
    INSERT INTO notifications (user_id, actor_id, type, post_id)
    VALUES (post_author, NEW.user_id, 'post_like', NEW.post_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_post_like ON post_likes;
CREATE TRIGGER trg_notify_post_like
AFTER INSERT ON post_likes
FOR EACH ROW EXECUTE FUNCTION notify_on_post_like();

CREATE OR REPLACE FUNCTION notify_on_post_reply()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  parent_author uuid;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT user_id INTO parent_author FROM posts WHERE id = NEW.parent_id;
  IF parent_author IS NOT NULL AND parent_author <> NEW.user_id THEN
    INSERT INTO notifications (user_id, actor_id, type, post_id)
    VALUES (parent_author, NEW.user_id, 'post_reply', NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_post_reply ON posts;
CREATE TRIGGER trg_notify_post_reply
AFTER INSERT ON posts
FOR EACH ROW EXECUTE FUNCTION notify_on_post_reply();
