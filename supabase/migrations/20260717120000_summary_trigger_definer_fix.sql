-- DEPENDENCY NOTE: like 20260716143630, this migration assumes the objects
-- created by the historical scripts/ bootstrap exist (user_match_ratings,
-- user_match_logs, match_rating_summary, match_watch_summary, matches).
--
-- Companion to 20260716143630_emergency_rls_hardening.sql: that migration
-- revokes summary-table writes from anon/authenticated, so the refresh
-- triggers that fire on user-client writes MUST be SECURITY DEFINER — as
-- INVOKER they run as `authenticated`, hit "permission denied" on the
-- summary write, and roll back the user's rating/log entirely. Shipping the
-- corrected definitions here (instead of only in hand-applied scripts) means
-- applying the migration chain in order is sufficient on its own: restore
-- rehearsals, region cutovers, and `supabase db push` all pick it up.
--
-- Beyond SECURITY DEFINER, these definitions also fix:
--  * updated_at is maintained on every recount.
--  * UPDATEs that change match_id refresh BOTH the old and new match
--    (previously the old match kept counting the departed row, and the
--    watch trigger did not fire on UPDATE at all).
--  * One aggregate scan per refresh instead of two scalar subqueries.
--  * Cascade deletes from matches no longer risk re-inserting a summary row
--    for the deleted match (FK violation aborting the delete).
--  * Concurrent writes to the same match are serialized with an advisory
--    lock so the ON CONFLICT loser can no longer persist a stale count
--    computed from a snapshot that predates the winner's commit.

begin;

set local lock_timeout = '5s';

create or replace function public.refresh_match_rating_summary()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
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

create or replace function public.refresh_match_watch_summary()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public as $$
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
drop trigger if exists trg_rating_summary on public.user_match_ratings;
create trigger trg_rating_summary
after insert or update or delete on public.user_match_ratings
for each row execute function public.refresh_match_rating_summary();

drop trigger if exists trg_watch_summary on public.user_match_logs;
create trigger trg_watch_summary
after insert or update or delete on public.user_match_logs
for each row execute function public.refresh_match_watch_summary();

commit;
