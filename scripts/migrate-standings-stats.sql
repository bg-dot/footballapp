-- Run in Supabase SQL editor (one time)

-- ─── Standings ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS standings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id       uuid REFERENCES seasons(id) ON DELETE CASCADE NOT NULL,
  team_id         uuid REFERENCES teams(id)   ON DELETE CASCADE NOT NULL,
  group_name      text,
  position        integer NOT NULL DEFAULT 0,
  played          integer DEFAULT 0,
  won             integer DEFAULT 0,
  drawn           integer DEFAULT 0,
  lost            integer DEFAULT 0,
  goals_for       integer DEFAULT 0,
  goals_against   integer DEFAULT 0,
  goal_difference integer DEFAULT 0,
  points          integer DEFAULT 0,
  form            text,
  updated_at      timestamptz DEFAULT now(),
  UNIQUE (season_id, team_id)
);

ALTER TABLE standings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "standings: public read" ON standings FOR SELECT USING (true);

-- ─── Match Statistics ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS match_statistics (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id   uuid REFERENCES matches(id) ON DELETE CASCADE NOT NULL,
  home       jsonb DEFAULT '{}',
  away       jsonb DEFAULT '{}',
  fetched_at timestamptz DEFAULT now(),
  UNIQUE (match_id)
);

ALTER TABLE match_statistics ENABLE ROW LEVEL SECURITY;
CREATE POLICY "match_statistics: public read" ON match_statistics FOR SELECT USING (true);
