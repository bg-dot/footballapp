-- ─────────────────────────────────────────────────────────────────────────────
-- Engagement features: prediction game, favorite team, list likes
-- Run this entire file ONCE in the Supabase SQL editor (after migrate-social.sql).
-- Safe to re-run: everything is IF NOT EXISTS / idempotent.
-- ─────────────────────────────────────────────────────────────────────────────


-- ═══ 1. Prediction game ══════════════════════════════════════════════════════
-- Users predict exact scores before kickoff. Scoring: exact score 5 points,
-- correct outcome 3 points. The AI model competes via match_predictions.

CREATE TABLE IF NOT EXISTS user_predictions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users(id)   ON DELETE CASCADE NOT NULL,
  match_id   uuid REFERENCES matches(id) ON DELETE CASCADE NOT NULL,
  home_score smallint NOT NULL CHECK (home_score BETWEEN 0 AND 20),
  away_score smallint NOT NULL CHECK (away_score BETWEEN 0 AND 20),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (user_id, match_id)
);

ALTER TABLE user_predictions ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  -- Own picks always visible; other people's picks only after kickoff
  -- (so nobody can copy the leaderboard leaders before a match starts)
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_predictions' AND policyname = 'predictions: read') THEN
    CREATE POLICY "predictions: read" ON user_predictions FOR SELECT USING (
      auth.uid() = user_id
      OR EXISTS (SELECT 1 FROM matches m WHERE m.id = match_id AND m.kickoff_at <= now())
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'user_predictions' AND policyname = 'predictions: owner write') THEN
    CREATE POLICY "predictions: owner write" ON user_predictions FOR ALL
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_predictions_match ON user_predictions (match_id);
CREATE INDEX IF NOT EXISTS idx_predictions_user  ON user_predictions (user_id);

-- Picks lock at kickoff. SECURITY DEFINER so the check can read matches
-- regardless of the caller's role.
CREATE OR REPLACE FUNCTION check_prediction_open()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM matches
    WHERE id = NEW.match_id AND status = 'scheduled' AND kickoff_at > now()
  ) THEN
    RAISE EXCEPTION 'Predictions are locked for this match';
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prediction_open ON user_predictions;
CREATE TRIGGER trg_prediction_open
BEFORE INSERT OR UPDATE ON user_predictions
FOR EACH ROW EXECUTE FUNCTION check_prediction_open();

-- Points per settled prediction (exact 5, outcome 3, miss 0)
CREATE OR REPLACE VIEW prediction_points
  WITH (security_invoker = on) AS
  SELECT
    p.user_id,
    p.match_id,
    date_trunc('week', m.kickoff_at)::date AS week_start,
    CASE
      WHEN p.home_score = m.home_score AND p.away_score = m.away_score THEN 5
      WHEN sign(p.home_score - p.away_score) = sign(m.home_score - m.away_score) THEN 3
      ELSE 0
    END AS points
  FROM user_predictions p
  JOIN matches m ON m.id = p.match_id
  WHERE m.status = 'finished' AND m.home_score IS NOT NULL AND m.away_score IS NOT NULL;

CREATE OR REPLACE VIEW weekly_leaderboard
  WITH (security_invoker = on) AS
  SELECT
    user_id,
    week_start,
    SUM(points)::int AS points,
    COUNT(*)::int AS predictions,
    SUM(CASE WHEN points = 5 THEN 1 ELSE 0 END)::int AS exact_hits
  FROM prediction_points
  GROUP BY user_id, week_start;

-- The AI model's weekly score, computed from its stored scoreline predictions
CREATE OR REPLACE VIEW model_weekly_points
  WITH (security_invoker = on) AS
  SELECT
    date_trunc('week', m.kickoff_at)::date AS week_start,
    SUM(CASE
      WHEN mp.likely_home_score = m.home_score AND mp.likely_away_score = m.away_score THEN 5
      WHEN sign(mp.likely_home_score - mp.likely_away_score) = sign(m.home_score - m.away_score) THEN 3
      ELSE 0
    END)::int AS points,
    COUNT(*)::int AS predictions
  FROM match_predictions mp
  JOIN matches m ON m.id = mp.match_id
  WHERE m.status = 'finished'
    AND m.home_score IS NOT NULL AND m.away_score IS NOT NULL
    AND mp.likely_home_score IS NOT NULL AND mp.likely_away_score IS NOT NULL
  GROUP BY 1;

GRANT SELECT ON prediction_points, weekly_leaderboard, model_weekly_points
  TO anon, authenticated;


-- ═══ 2. Favorite team ════════════════════════════════════════════════════════

ALTER TABLE users ADD COLUMN IF NOT EXISTS favorite_team_id uuid REFERENCES teams(id) ON DELETE SET NULL;


-- ═══ 3. List likes ═══════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS list_likes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users(id)      ON DELETE CASCADE NOT NULL,
  list_id    uuid REFERENCES user_lists(id) ON DELETE CASCADE NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, list_id)
);

ALTER TABLE list_likes ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'list_likes' AND policyname = 'list_likes: public read') THEN
    CREATE POLICY "list_likes: public read" ON list_likes FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'list_likes' AND policyname = 'list_likes: owner insert') THEN
    CREATE POLICY "list_likes: owner insert" ON list_likes FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'list_likes' AND policyname = 'list_likes: owner delete') THEN
    CREATE POLICY "list_likes: owner delete" ON list_likes FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_list_likes_list ON list_likes (list_id);

CREATE OR REPLACE VIEW list_like_counts
  WITH (security_invoker = on) AS
  SELECT list_id, COUNT(*)::int AS like_count
  FROM list_likes
  GROUP BY list_id;

GRANT SELECT ON list_like_counts TO anon, authenticated;
