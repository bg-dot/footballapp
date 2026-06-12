-- Run in Supabase SQL editor (one time)
--
-- Player profiles, derived from bsd_match_data.lineups/incidents (player
-- names are not normalized at the source, so identity here is name-based).

CREATE TABLE IF NOT EXISTS players (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  slug            text UNIQUE NOT NULL,
  position        text,
  current_team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
  appearances     integer DEFAULT 0,
  goals           integer DEFAULT 0,
  own_goals       integer DEFAULT 0,
  yellow_cards    integer DEFAULT 0,
  red_cards       integer DEFAULT 0,
  first_seen_at   timestamptz,
  last_seen_at    timestamptz,
  updated_at      timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS player_appearances (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id      uuid REFERENCES players(id) ON DELETE CASCADE NOT NULL,
  match_id       uuid REFERENCES matches(id) ON DELETE CASCADE NOT NULL,
  team_id        uuid REFERENCES teams(id)    ON DELETE SET NULL,
  position       text,
  jersey_number  integer,
  started        boolean DEFAULT true,
  goals          integer DEFAULT 0,
  own_goals      integer DEFAULT 0,
  yellow_card    boolean DEFAULT false,
  red_card       boolean DEFAULT false,
  sub_in_minute  integer,
  sub_out_minute integer,
  UNIQUE (player_id, match_id)
);

CREATE INDEX IF NOT EXISTS idx_player_appearances_player ON player_appearances(player_id);
CREATE INDEX IF NOT EXISTS idx_player_appearances_match  ON player_appearances(match_id);

-- ─── Player ratings (mirrors user_match_ratings) ─────────────────────────────
CREATE TABLE IF NOT EXISTS user_player_ratings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  player_id  uuid REFERENCES players(id)    ON DELETE CASCADE NOT NULL,
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 10),
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, player_id)
);

CREATE TABLE IF NOT EXISTS player_rating_summary (
  player_id     uuid PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  avg_rating    float,
  total_ratings integer,
  updated_at    timestamptz DEFAULT now()
);

ALTER TABLE players               ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_appearances    ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_player_ratings   ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_rating_summary ENABLE ROW LEVEL SECURITY;

CREATE POLICY "players: public read"            ON players               FOR SELECT USING (true);
CREATE POLICY "player_appearances: public read" ON player_appearances    FOR SELECT USING (true);
CREATE POLICY "player_rating_summary: public read" ON player_rating_summary FOR SELECT USING (true);

CREATE POLICY "player_ratings: public read" ON user_player_ratings FOR SELECT USING (true);
CREATE POLICY "player_ratings: owner write" ON user_player_ratings FOR ALL    USING (auth.uid() = user_id);

-- ─── Trigger: keep player_rating_summary up to date ──────────────────────────
CREATE OR REPLACE FUNCTION refresh_player_rating_summary()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  target_player_id uuid;
BEGIN
  target_player_id := COALESCE(NEW.player_id, OLD.player_id);
  INSERT INTO player_rating_summary (player_id, avg_rating, total_ratings, updated_at)
  SELECT player_id, AVG(rating)::float, COUNT(*), now()
  FROM user_player_ratings
  WHERE player_id = target_player_id
  GROUP BY player_id
  ON CONFLICT (player_id) DO UPDATE
    SET avg_rating    = EXCLUDED.avg_rating,
        total_ratings = EXCLUDED.total_ratings,
        updated_at    = now();

  -- No ratings left for this player: clear the summary row
  IF NOT EXISTS (SELECT 1 FROM user_player_ratings WHERE player_id = target_player_id) THEN
    DELETE FROM player_rating_summary WHERE player_id = target_player_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_player_rating_summary ON user_player_ratings;
CREATE TRIGGER trg_player_rating_summary
AFTER INSERT OR UPDATE OR DELETE ON user_player_ratings
FOR EACH ROW EXECUTE FUNCTION refresh_player_rating_summary();
