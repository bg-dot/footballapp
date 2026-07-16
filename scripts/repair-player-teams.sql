-- ─────────────────────────────────────────────────────────────────────────────
-- Repair players.current_team_id from actual appearance history
-- Run in the Supabase SQL editor. Idempotent — recomputes from source of
-- truth, safe to re-run any time.
--
-- Symptom this fixes: /players list showed stars at wrong clubs (e.g.
-- Mbappé/Donnarumma at "Clermont Foot") because players.current_team_id held
-- a stale value, while the player detail page — which derives the club from
-- the most recent player_appearances row — showed the correct team. This
-- makes the stored column agree with the derivation the detail page trusts:
-- the team of the player's most recent appearance in a finished match.
-- ─────────────────────────────────────────────────────────────────────────────

UPDATE players p
SET current_team_id = derived.team_id
FROM (
  SELECT DISTINCT ON (pa.player_id)
         pa.player_id, pa.team_id
  FROM player_appearances pa
  JOIN matches m ON m.id = pa.match_id
  WHERE m.status = 'finished'
    AND m.kickoff_at <= now()
  ORDER BY pa.player_id, m.kickoff_at DESC
) AS derived
WHERE p.id = derived.player_id
  AND p.current_team_id IS DISTINCT FROM derived.team_id;

-- Report how many rows were fixed (run separately if you want the count
-- before/after; the UPDATE above already returns the affected row count).
