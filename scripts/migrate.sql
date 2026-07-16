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

-- Ratings: anyone can read; only owner can write
CREATE POLICY "ratings: public read"  ON user_match_ratings FOR SELECT USING (true);
CREATE POLICY "ratings: owner write"  ON user_match_ratings FOR ALL    USING (auth.uid() = user_id);

-- Logs: anyone can read; only owner can write
CREATE POLICY "logs: public read"     ON user_match_logs    FOR SELECT USING (true);
CREATE POLICY "logs: owner write"     ON user_match_logs    FOR ALL    USING (auth.uid() = user_id);

-- Lists: public lists visible to all; owner sees own private lists too
CREATE POLICY "lists: public read"    ON user_lists         FOR SELECT USING (is_public = true OR auth.uid() = user_id);
CREATE POLICY "lists: owner write"    ON user_lists         FOR ALL    USING (auth.uid() = user_id);

-- List matches: readable if the parent list is readable; only list owner can write
CREATE POLICY "list_matches: public read"  ON user_list_matches FOR SELECT USING (true);
CREATE POLICY "list_matches: owner write"  ON user_list_matches FOR ALL    USING (
  auth.uid() = (SELECT user_id FROM user_lists WHERE id = list_id)
);

-- ─── Triggers: keep match_rating_summary up to date ──────────────────────────
-- KEPT IN SYNC WITH scripts/migrate-perf.sql (the canonical definition).
-- SECURITY DEFINER is required: the emergency RLS migration revokes summary-
-- table writes from client roles, and these triggers fire on user-client
-- inserts. The INSERT VALUES shape (not INSERT…SELECT…GROUP BY) is required
-- so deleting the last row still writes a zero instead of going stale.
CREATE OR REPLACE FUNCTION refresh_match_rating_summary()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_match_id uuid;
BEGIN
  target_match_id := COALESCE(NEW.match_id, OLD.match_id);
  INSERT INTO match_rating_summary (match_id, avg_rating, total_ratings)
  VALUES (
    target_match_id,
    COALESCE((SELECT AVG(rating)::float FROM user_match_ratings WHERE match_id = target_match_id), 0),
    (SELECT COUNT(*) FROM user_match_ratings WHERE match_id = target_match_id)
  )
  ON CONFLICT (match_id) DO UPDATE
    SET avg_rating    = EXCLUDED.avg_rating,
        total_ratings = EXCLUDED.total_ratings;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rating_summary ON user_match_ratings;
CREATE TRIGGER trg_rating_summary
AFTER INSERT OR UPDATE OR DELETE ON user_match_ratings
FOR EACH ROW EXECUTE FUNCTION refresh_match_rating_summary();

-- ─── Triggers: keep match_watch_summary up to date ───────────────────────────
-- KEPT IN SYNC WITH scripts/migrate-perf.sql — see the rating trigger above
-- for why SECURITY DEFINER and the VALUES shape are both required.
CREATE OR REPLACE FUNCTION refresh_match_watch_summary()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_match_id uuid;
BEGIN
  target_match_id := COALESCE(NEW.match_id, OLD.match_id);
  INSERT INTO match_watch_summary (match_id, total_watchers)
  VALUES (
    target_match_id,
    (SELECT COUNT(*) FROM user_match_logs WHERE match_id = target_match_id)
  )
  ON CONFLICT (match_id) DO UPDATE
    SET total_watchers = EXCLUDED.total_watchers;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_watch_summary ON user_match_logs;
CREATE TRIGGER trg_watch_summary
AFTER INSERT OR DELETE ON user_match_logs
FOR EACH ROW EXECUTE FUNCTION refresh_match_watch_summary();
