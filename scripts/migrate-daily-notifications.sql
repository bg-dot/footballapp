-- ─────────────────────────────────────────────────────────────────────────────
-- Notifications + daily game
-- Run this ONCE in the Supabase SQL editor (after the previous migrations).
-- Safe to re-run: everything is IF NOT EXISTS / idempotent.
-- ─────────────────────────────────────────────────────────────────────────────


-- ═══ 1. Notifications ════════════════════════════════════════════════════════
-- Created exclusively by SECURITY DEFINER triggers (no client inserts), so
-- nobody can forge notifications. Recipients can read, mark read and delete.

CREATE TABLE IF NOT EXISTS notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,  -- recipient
  actor_id   uuid REFERENCES users(id) ON DELETE CASCADE NOT NULL,  -- who did it
  type       text NOT NULL CHECK (type IN ('follow', 'reply', 'comment_like')),
  match_id   uuid REFERENCES matches(id)  ON DELETE CASCADE,
  comment_id uuid REFERENCES comments(id) ON DELETE CASCADE,
  read       boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'notifications' AND policyname = 'notifications: own read') THEN
    CREATE POLICY "notifications: own read" ON notifications FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'notifications' AND policyname = 'notifications: own update') THEN
    CREATE POLICY "notifications: own update" ON notifications FOR UPDATE
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'notifications' AND policyname = 'notifications: own delete') THEN
    CREATE POLICY "notifications: own delete" ON notifications FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications (user_id) WHERE read = false;

-- New follower
CREATE OR REPLACE FUNCTION notify_on_follow()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO notifications (user_id, actor_id, type)
  VALUES (NEW.following_id, NEW.follower_id, 'follow');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_follow ON user_follows;
CREATE TRIGGER trg_notify_follow
AFTER INSERT ON user_follows
FOR EACH ROW EXECUTE FUNCTION notify_on_follow();

-- Reply to your comment
CREATE OR REPLACE FUNCTION notify_on_reply()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  parent_author uuid;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT user_id INTO parent_author FROM comments WHERE id = NEW.parent_id;
  IF parent_author IS NOT NULL AND parent_author <> NEW.user_id THEN
    INSERT INTO notifications (user_id, actor_id, type, match_id, comment_id)
    VALUES (parent_author, NEW.user_id, 'reply', NEW.match_id, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_reply ON comments;
CREATE TRIGGER trg_notify_reply
AFTER INSERT ON comments
FOR EACH ROW EXECUTE FUNCTION notify_on_reply();

-- Like on your comment
CREATE OR REPLACE FUNCTION notify_on_comment_like()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  comment_author uuid;
  comment_match  uuid;
BEGIN
  SELECT user_id, match_id INTO comment_author, comment_match FROM comments WHERE id = NEW.comment_id;
  IF comment_author IS NOT NULL AND comment_author <> NEW.user_id THEN
    INSERT INTO notifications (user_id, actor_id, type, match_id, comment_id)
    VALUES (comment_author, NEW.user_id, 'comment_like', comment_match, NEW.comment_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_comment_like ON comment_likes;
CREATE TRIGGER trg_notify_comment_like
AFTER INSERT ON comment_likes
FOR EACH ROW EXECUTE FUNCTION notify_on_comment_like();


-- ═══ 2. Daily game: guess the score of a finished match ═════════════════════

CREATE TABLE IF NOT EXISTS user_daily_plays (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users(id)   ON DELETE CASCADE NOT NULL,
  day        date NOT NULL,
  match_id   uuid REFERENCES matches(id) ON DELETE CASCADE NOT NULL,
  home_guess smallint NOT NULL CHECK (home_guess BETWEEN 0 AND 20),
  away_guess smallint NOT NULL CHECK (away_guess BETWEEN 0 AND 20),
  points     smallint NOT NULL DEFAULT 0 CHECK (points BETWEEN 0 AND 2),
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, day)
);

ALTER TABLE user_daily_plays ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_daily_plays' AND policyname = 'daily: own all') THEN
    CREATE POLICY "daily: own all" ON user_daily_plays FOR ALL
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_daily_user_day ON user_daily_plays (user_id, day DESC);
