-- ─────────────────────────────────────────────────────────────────────────────
-- Search quality: trigram relevance ranking + missing indexes
-- Run this entire file ONCE in the Supabase SQL editor.
-- Safe to re-run: everything is IF NOT EXISTS / CREATE OR REPLACE.
--
-- pg_trgm is already enabled (scripts/migrate-hardening.sql), with a GIN
-- index on teams.name only. Search everywhere else was plain ILIKE ordered
-- alphabetically — no typo tolerance, no relevance ranking. This adds the
-- missing indexes and a small set of RPC functions (PostgREST's `.order()`
-- can't call `similarity()` directly) that teams/players/users/competitions
-- search now calls instead of raw `.ilike().order('name')`.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_players_name_trgm       ON players USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_players_slug_trgm       ON players USING gin (slug gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_users_username_trgm     ON users USING gin (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_competitions_name_trgm  ON competitions USING gin (name gin_trgm_ops);

-- Each function keeps the existing ILIKE substring match (so today's results
-- are still a subset of tomorrow's — no recall regression) and ORs in
-- pg_trgm's `%` similarity operator (catches typos ILIKE would miss, e.g.
-- "mesi" -> "Messi"), then orders everything by similarity() instead of
-- alphabetically.

CREATE OR REPLACE FUNCTION search_teams(q text, max_rows int DEFAULT 5)
RETURNS TABLE (id uuid, name text, logo_url text)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT id, name, logo_url
  FROM teams
  WHERE name ILIKE '%' || q || '%' OR name % q
  ORDER BY similarity(name, q) DESC, name ASC
  LIMIT max_rows;
$$;

CREATE OR REPLACE FUNCTION search_competitions(q text, max_rows int DEFAULT 3)
RETURNS TABLE (name text, slug text, logo_url text)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT name, slug, logo_url
  FROM competitions
  WHERE name ILIKE '%' || q || '%' OR name % q
  ORDER BY similarity(name, q) DESC, name ASC
  LIMIT max_rows;
$$;

CREATE OR REPLACE FUNCTION search_users(q text, max_rows int DEFAULT 3)
RETURNS TABLE (username text, avatar_url text)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT username, avatar_url
  FROM users
  WHERE username ILIKE '%' || q || '%' OR username % q
  ORDER BY similarity(username, q) DESC, username ASC
  LIMIT max_rows;
$$;

-- Players search matches both the display name and the accent-free slug
-- (see lib/slugify.ts's playerSearchOrFilter — same reasoning: "mbappe"
-- needs to find "K. Mbappé"), so this takes both the raw and slugified
-- query and ranks by whichever similarity is higher. Flattens the
-- current-team join into two columns since RPC returns can't embed relations
-- the way PostgREST's `.select()` can — the route reassembles the nested shape.
CREATE OR REPLACE FUNCTION search_players(q text, slug_q text, max_rows int DEFAULT 4)
RETURNS TABLE (
  id uuid, name text, slug text, "position" text, appearances int, goals int,
  team_name text, team_logo_url text
)
LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT p.id, p.name, p.slug, p.position, p.appearances, p.goals,
         t.name AS team_name, t.logo_url AS team_logo_url
  FROM players p
  LEFT JOIN teams t ON t.id = p.current_team_id
  WHERE p.name ILIKE '%' || q || '%' OR p.slug ILIKE '%' || slug_q || '%'
     OR p.name % q OR p.slug % slug_q
  ORDER BY GREATEST(similarity(p.name, q), similarity(p.slug, slug_q)) DESC,
           p.appearances DESC NULLS LAST
  LIMIT max_rows;
$$;

GRANT EXECUTE ON FUNCTION search_teams(text, int)          TO anon, authenticated;
GRANT EXECUTE ON FUNCTION search_competitions(text, int)   TO anon, authenticated;
GRANT EXECUTE ON FUNCTION search_users(text, int)          TO anon, authenticated;
GRANT EXECUTE ON FUNCTION search_players(text, text, int)  TO anon, authenticated;
