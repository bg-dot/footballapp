-- Stadium coordinates for the "stadiums I've visited" map.
-- Populated by scripts/geocode-venues.js (Nominatim, one-time + incremental).
-- Run this in the Supabase SQL editor before running the geocoder.

CREATE TABLE IF NOT EXISTS venues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,          -- matches matches.venue exactly
  city text,
  country text,
  lat double precision,
  lng double precision,
  geocoded_at timestamptz,            -- null = not yet attempted
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS venues_name_idx ON venues (name);
