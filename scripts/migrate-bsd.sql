-- Run in Supabase SQL editor (one time)

-- ─── Fix Süper Lig "current" season flags + add missing 2025/26 ────────────────
-- Every season synced via scripts/sync.js was upserted with current=true and
-- never unset, so 2022/2023/2024 are all marked current. The actual current
-- season (2025/26) is missing entirely.
UPDATE seasons SET current = false
WHERE competition_id = 'eb055469-62df-4be0-b6b4-e31195c54d4e';

INSERT INTO seasons (competition_id, year, current)
VALUES ('eb055469-62df-4be0-b6b4-e31195c54d4e', '2025', true)
ON CONFLICT (competition_id, year) DO UPDATE SET current = true;

-- ─── BSD external IDs ───────────────────────────────────────────────────────
-- api_football_id is the upsert key for the existing API-Football sync;
-- BSD-sourced rows use these instead and won't have an api_football_id.
ALTER TABLE matches ALTER COLUMN api_football_id DROP NOT NULL;
ALTER TABLE teams   ALTER COLUMN api_football_id DROP NOT NULL;

ALTER TABLE matches ADD COLUMN IF NOT EXISTS bsd_event_id integer UNIQUE;
ALTER TABLE teams   ADD COLUMN IF NOT EXISTS bsd_team_id  integer UNIQUE;

-- ─── BSD enrichment: lineups, incidents, head-to-head, ML prediction, stats ──
CREATE TABLE IF NOT EXISTS bsd_match_data (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id   uuid REFERENCES matches(id) ON DELETE CASCADE NOT NULL,
  lineups    jsonb,
  incidents  jsonb,
  h2h        jsonb,
  prediction jsonb,
  stats      jsonb,
  fetched_at timestamptz DEFAULT now(),
  UNIQUE (match_id)
);

ALTER TABLE bsd_match_data ENABLE ROW LEVEL SECURITY;
CREATE POLICY "bsd_match_data: public read" ON bsd_match_data FOR SELECT USING (true);
