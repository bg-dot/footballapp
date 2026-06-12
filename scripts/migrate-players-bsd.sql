-- Run in Supabase SQL editor (one time)
--
-- BSD (sports.bzzoiro.com) /api/v2/players/ profile enrichment columns.
-- bsd_player_id is the match/upsert key set by scripts/bsd-sync-players.js.

ALTER TABLE players ADD COLUMN IF NOT EXISTS bsd_player_id     integer UNIQUE;
ALTER TABLE players ADD COLUMN IF NOT EXISTS short_name        text;
ALTER TABLE players ADD COLUMN IF NOT EXISTS specific_position text;
ALTER TABLE players ADD COLUMN IF NOT EXISTS nationality       text;
ALTER TABLE players ADD COLUMN IF NOT EXISTS date_of_birth     date;
ALTER TABLE players ADD COLUMN IF NOT EXISTS height_cm         integer;
ALTER TABLE players ADD COLUMN IF NOT EXISTS weight_kg         integer;
ALTER TABLE players ADD COLUMN IF NOT EXISTS preferred_foot    text;
ALTER TABLE players ADD COLUMN IF NOT EXISTS market_value_eur  bigint;
ALTER TABLE players ADD COLUMN IF NOT EXISTS contract_until    date;
ALTER TABLE players ADD COLUMN IF NOT EXISTS availability      text;
ALTER TABLE players ADD COLUMN IF NOT EXISTS bsd_rating        numeric;
ALTER TABLE players ADD COLUMN IF NOT EXISTS potential         text;
ALTER TABLE players ADD COLUMN IF NOT EXISTS injury_risk       text;
ALTER TABLE players ADD COLUMN IF NOT EXISTS wage_eur_annual   bigint;
ALTER TABLE players ADD COLUMN IF NOT EXISTS attributes        jsonb;
ALTER TABLE players ADD COLUMN IF NOT EXISTS strengths         jsonb;
ALTER TABLE players ADD COLUMN IF NOT EXISTS weaknesses        jsonb;
