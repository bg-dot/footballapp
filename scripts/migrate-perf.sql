-- ─────────────────────────────────────────────────────────────────────────────
-- Performance hardening: missing indexes, summary-trigger fix, RLS initplan
-- Run this entire file ONCE in the Supabase SQL editor.
-- Safe to re-run: everything is IF NOT EXISTS / CREATE OR REPLACE / guarded.
--
-- Grounded in a full index-coverage audit (existing indexes vs actual query
-- shapes in app code). The feed fan-out, follows, and like-lookup paths were
-- confirmed already covered — this file only adds what was missing.
--
-- Deliberately deferred (revisit at scale, not needed now):
--  * Incremental ±1 counter triggers — today every log/like/rating write
--    recomputes COUNT(*) for its match; cost grows with that match's
--    popularity. Fine until a single match approaches ~10k interactions.
--  * Denormalizing kickoff_at into match_watch_summary so the weekly
--    "Popular this week" query is fully index-served (the total_watchers
--    index below covers the all-time fallback and gives the planner an
--    ordered path; the 7-day variant still filters via the matches join).
-- ─────────────────────────────────────────────────────────────────────────────

-- ═══ 1. Missing indexes ══════════════════════════════════════════════════════

-- HIGH — homepage "Popular this week": ORDER BY total_watchers DESC LIMIT 6
-- was a full-table scan + sort on every regen (PK on match_id only).
CREATE INDEX IF NOT EXISTS idx_watch_summary_total
  ON match_watch_summary (total_watchers DESC);

-- MEDIUM-HIGH — every schedule surface (WeeklySchedule, RoundSchedule,
-- WorldCupBanner, league pages) filters season_id IN (...) + kickoff_at range
-- + ORDER BY kickoff_at. The planner previously had to pick season_id OR
-- kickoff_at, never both.
CREATE INDEX IF NOT EXISTS idx_matches_season_kickoff
  ON matches (season_id, kickoff_at DESC);
-- idx_matches_season_id is now a redundant left-prefix of the composite.
DROP INDEX IF EXISTS idx_matches_season_id;

-- LOW-MEDIUM — profile "Lists" section reads user_lists by user_id (FK was
-- unindexed; only a partial is_public index existed).
CREATE INDEX IF NOT EXISTS idx_lists_user
  ON user_lists (user_id, created_at DESC);

-- LOW — unindexed ON DELETE CASCADE FKs: a parent delete (user/match/post)
-- seqscans these children without them. Not on any read hot path.
CREATE INDEX IF NOT EXISTS idx_notifications_actor   ON notifications (actor_id);
CREATE INDEX IF NOT EXISTS idx_notifications_match   ON notifications (match_id)   WHERE match_id   IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_comment ON notifications (comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_post    ON notifications (post_id)    WHERE post_id    IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_list_matches_match    ON user_list_matches (match_id);
CREATE INDEX IF NOT EXISTS idx_daily_match           ON user_daily_plays (match_id);

-- ═══ 2. Summary-trigger correctness fix ══════════════════════════════════════
-- The watch/rating refresh triggers used INSERT … SELECT … GROUP BY …
-- ON CONFLICT. When the LAST row for a match is deleted, the SELECT returns
-- zero rows, nothing conflicts, and the summary keeps a stale non-zero count
-- forever. The like-summary trigger (migrate-likes-summary.sql) already uses
-- the correct INSERT VALUES ((SELECT …)) shape, which always yields a row —
-- align the other two with it.

-- SECURITY DEFINER is load-bearing here: the emergency RLS migration
-- (supabase/migrations/20260716143630) revokes writes on the summary tables
-- from anon/authenticated. These AFTER triggers fire on user-client inserts
-- into user_match_logs/user_match_ratings — as INVOKER they'd run as
-- `authenticated`, hit "permission denied" on the summary write, and roll
-- back the user's rating/log entirely. search_path pinned per the same
-- migration's function-hardening convention.
CREATE OR REPLACE FUNCTION refresh_match_watch_summary()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_match_id uuid;
BEGIN
  target_match_id := COALESCE(NEW.match_id, OLD.match_id);
  INSERT INTO match_watch_summary (match_id, total_watchers, updated_at)
  VALUES (
    target_match_id,
    (SELECT COUNT(*) FROM user_match_logs WHERE match_id = target_match_id),
    now()
  )
  ON CONFLICT (match_id) DO UPDATE
    SET total_watchers = EXCLUDED.total_watchers,
        updated_at     = EXCLUDED.updated_at;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION refresh_match_rating_summary()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_match_id uuid;
BEGIN
  target_match_id := COALESCE(NEW.match_id, OLD.match_id);
  INSERT INTO match_rating_summary (match_id, avg_rating, total_ratings, updated_at)
  VALUES (
    target_match_id,
    COALESCE((SELECT AVG(rating)::float FROM user_match_ratings WHERE match_id = target_match_id), 0),
    (SELECT COUNT(*) FROM user_match_ratings WHERE match_id = target_match_id),
    now()
  )
  ON CONFLICT (match_id) DO UPDATE
    SET avg_rating    = EXCLUDED.avg_rating,
        total_ratings = EXCLUDED.total_ratings,
        updated_at    = EXCLUDED.updated_at;
  RETURN NEW;
END;
$$;

-- Repair any summaries already left stale by the old trigger shape: zero out
-- rows whose source rows are gone. (Recompute-from-source is idempotent.)
UPDATE match_watch_summary s
SET total_watchers = 0, updated_at = now()
WHERE total_watchers <> 0
  AND NOT EXISTS (SELECT 1 FROM user_match_logs l WHERE l.match_id = s.match_id);

UPDATE match_rating_summary s
SET avg_rating = 0, total_ratings = 0, updated_at = now()
WHERE total_ratings <> 0
  AND NOT EXISTS (SELECT 1 FROM user_match_ratings r WHERE r.match_id = s.match_id);

-- ═══ 3. RLS initplan optimization ════════════════════════════════════════════
-- Bare auth.uid() in a policy is re-evaluated per ROW; (select auth.uid())
-- is evaluated once per query as an initplan (Supabase's documented
-- optimization). Rewrite the policies that guard multi-row reads/writes on
-- growing tables. DROP + CREATE is the only way to change a policy body.

DROP POLICY IF EXISTS "notifications: own read" ON notifications;
CREATE POLICY "notifications: own read" ON notifications
  FOR SELECT USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "notifications: own update" ON notifications;
CREATE POLICY "notifications: own update" ON notifications
  FOR UPDATE USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "notifications: own delete" ON notifications;
CREATE POLICY "notifications: own delete" ON notifications
  FOR DELETE USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "lists: public read" ON user_lists;
CREATE POLICY "lists: public read" ON user_lists
  FOR SELECT USING (is_public = true OR (select auth.uid()) = user_id);

DROP POLICY IF EXISTS "lists: owner write" ON user_lists;
CREATE POLICY "lists: owner write" ON user_lists
  FOR ALL USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "list_matches: owner write" ON user_list_matches;
CREATE POLICY "list_matches: owner write" ON user_list_matches
  FOR ALL USING (
    (select auth.uid()) = (SELECT user_id FROM user_lists WHERE id = list_id)
  );

DROP POLICY IF EXISTS "daily: own all" ON user_daily_plays;
CREATE POLICY "daily: own all" ON user_daily_plays
  FOR ALL USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

-- ═══ 4. Daily-game points integrity (security-review finding) ════════════════
-- The "daily: own all" policy lets a client INSERT its own user_daily_plays
-- row directly through PostgREST with points set to anything the CHECK
-- (0–2) allows — i.e. self-award 2 points without guessing right. Recompute
-- points server-side from the actual match score on every insert/update so
-- the client-supplied value is irrelevant. Mirrors lib/daily.ts dailyPoints:
-- exact score = 2, correct result = 1, else 0.
CREATE OR REPLACE FUNCTION enforce_daily_points()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  actual_home int;
  actual_away int;
BEGIN
  SELECT home_score, away_score INTO actual_home, actual_away
  FROM matches WHERE id = NEW.match_id;

  IF actual_home IS NULL OR actual_away IS NULL THEN
    NEW.points := 0;
  ELSIF NEW.home_guess = actual_home AND NEW.away_guess = actual_away THEN
    NEW.points := 2;
  ELSIF sign(NEW.home_guess - NEW.away_guess) = sign(actual_home - actual_away) THEN
    NEW.points := 1;
  ELSE
    NEW.points := 0;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_daily_points ON user_daily_plays;
CREATE TRIGGER trg_enforce_daily_points
BEFORE INSERT OR UPDATE ON user_daily_plays
FOR EACH ROW EXECUTE FUNCTION enforce_daily_points();

-- Repair any already-inflated rows (recompute from source of truth).
UPDATE user_daily_plays p
SET points = CASE
  WHEN m.home_score IS NULL OR m.away_score IS NULL THEN 0
  WHEN p.home_guess = m.home_score AND p.away_guess = m.away_score THEN 2
  WHEN sign(p.home_guess - p.away_guess) = sign(m.home_score - m.away_score) THEN 1
  ELSE 0
END
FROM matches m
WHERE m.id = p.match_id
  AND p.points <> CASE
    WHEN m.home_score IS NULL OR m.away_score IS NULL THEN 0
    WHEN p.home_guess = m.home_score AND p.away_guess = m.away_score THEN 2
    WHEN sign(p.home_guess - p.away_guess) = sign(m.home_score - m.away_score) THEN 1
    ELSE 0
  END;
