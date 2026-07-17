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
-- CANONICAL DEFINITION: supabase/migrations/20260717120000_summary_trigger_definer_fix.sql
-- — the bodies below are byte-identical to it; edit both together (the
-- migration is what production tooling applies; this copy exists so the
-- hand-run bootstrap chain produces the same schema).
--
-- What these definitions fix over the original INSERT … SELECT … GROUP BY:
--  * SECURITY DEFINER is load-bearing: the emergency RLS migration
--    (supabase/migrations/20260716143630) revokes summary-table writes from
--    anon/authenticated, and these AFTER triggers fire on user-client writes
--    — as INVOKER they'd fail the summary write and roll back the user's
--    rating/log entirely. search_path pinned to pg_catalog, public per that
--    migration's convention.
--  * Deleting the LAST row for a match still writes a zero (the aggregate
--    has no GROUP BY, so it always yields exactly one row).
--  * UPDATEs that change match_id refresh BOTH matches; cascade deletes from
--    matches are skipped (upserting would violate the summary FK); one scan
--    computes all aggregates; an advisory lock serializes concurrent
--    recomputes of the same match so a stale count cannot win the conflict.

CREATE OR REPLACE FUNCTION public.refresh_match_rating_summary()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE
  mid uuid;
BEGIN
  FOREACH mid IN ARRAY (
    CASE TG_OP
      WHEN 'INSERT' THEN ARRAY[NEW.match_id]
      WHEN 'DELETE' THEN ARRAY[OLD.match_id]
      -- Deterministic order (least first) so two concurrent updates moving
      -- rows between the same two matches cannot deadlock on the locks below.
      ELSE CASE WHEN NEW.match_id IS DISTINCT FROM OLD.match_id
                THEN ARRAY[least(NEW.match_id, OLD.match_id), greatest(NEW.match_id, OLD.match_id)]
                ELSE ARRAY[NEW.match_id] END
    END
  ) LOOP
    -- Serialize recomputes per match: under READ COMMITTED, two concurrent
    -- writers would each COUNT a snapshot missing the other's row, and the
    -- ON CONFLICT loser would persist its stale precomputed value.
    PERFORM pg_advisory_xact_lock(hashtextextended('match_rating_summary:' || mid::text, 0));
    -- Skip matches deleted in this transaction: ON DELETE CASCADE from
    -- matches fires these row triggers after the match row is gone, and an
    -- upsert here would violate the summary table's FK (the summary row is
    -- cascade-deleted anyway, so there is nothing to refresh).
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM matches WHERE id = mid);
    INSERT INTO match_rating_summary (match_id, avg_rating, total_ratings, updated_at)
    SELECT mid, COALESCE(AVG(rating)::float, 0), COUNT(*), now()
    FROM user_match_ratings
    WHERE match_id = mid
    ON CONFLICT (match_id) DO UPDATE
      SET avg_rating    = EXCLUDED.avg_rating,
          total_ratings = EXCLUDED.total_ratings,
          updated_at    = EXCLUDED.updated_at;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_match_watch_summary()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE
  mid uuid;
BEGIN
  FOREACH mid IN ARRAY (
    CASE TG_OP
      WHEN 'INSERT' THEN ARRAY[NEW.match_id]
      WHEN 'DELETE' THEN ARRAY[OLD.match_id]
      -- Deterministic order (least first) so two concurrent updates moving
      -- rows between the same two matches cannot deadlock on the locks below.
      ELSE CASE WHEN NEW.match_id IS DISTINCT FROM OLD.match_id
                THEN ARRAY[least(NEW.match_id, OLD.match_id), greatest(NEW.match_id, OLD.match_id)]
                ELSE ARRAY[NEW.match_id] END
    END
  ) LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('match_watch_summary:' || mid::text, 0));
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM matches WHERE id = mid);
    INSERT INTO match_watch_summary (match_id, total_watchers, updated_at)
    SELECT mid, COUNT(*), now()
    FROM user_match_logs
    WHERE match_id = mid
    ON CONFLICT (match_id) DO UPDATE
      SET total_watchers = EXCLUDED.total_watchers,
          updated_at     = EXCLUDED.updated_at;
  END LOOP;
  RETURN NULL;
END;
$$;

-- The watch trigger previously fired only on INSERT OR DELETE, so an UPDATE
-- changing a log's match_id refreshed neither match. Recreate both triggers
-- with the full event list.
DROP TRIGGER IF EXISTS trg_rating_summary ON user_match_ratings;
CREATE TRIGGER trg_rating_summary
AFTER INSERT OR UPDATE OR DELETE ON user_match_ratings
FOR EACH ROW EXECUTE FUNCTION refresh_match_rating_summary();

DROP TRIGGER IF EXISTS trg_watch_summary ON user_match_logs;
CREATE TRIGGER trg_watch_summary
AFTER INSERT OR UPDATE OR DELETE ON user_match_logs
FOR EACH ROW EXECUTE FUNCTION refresh_match_watch_summary();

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
-- search_path pinned inline: CREATE OR REPLACE discards any ALTER FUNCTION
-- … SET search_path applied elsewhere (the emergency RLS migration pins this
-- function), so re-running this file must not silently un-pin it.
CREATE OR REPLACE FUNCTION enforce_daily_points()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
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
