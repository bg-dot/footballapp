-- DEPENDENCY NOTE: this migration is NOT standalone. It ALTERs functions and
-- tables created by the historical hand-applied scripts/migrate-*.sql
-- bootstrap chain (posts, players, search RPCs, summary tables) and errors
-- on a database where those haven't run first. Per docs/operations-runbook.md,
-- this directory is the canonical production migration history; the scripts/
-- chain is the historical bootstrap input.
--
-- COMPANION FIX: the summary-table lockdown below (revoke writes on
-- match_watch_summary / match_rating_summary) requires their refresh
-- triggers to be SECURITY DEFINER — as INVOKER they run as `authenticated`,
-- fail the summary write, and roll back every user rating/log insert. The
-- corrected definitions ship in 20260717120000_summary_trigger_definer_fix.sql,
-- so applying this directory in order is sufficient on its own.

begin;

-- Fail quickly instead of waiting behind a long-running lock in production.
set local lock_timeout = '5s';

-- Public catalogue data remains readable, but browser roles may no longer
-- mutate ingestion-owned tables. The service_role is intentionally untouched.
alter table public.users enable row level security;
alter table public.matches enable row level security;
alter table public.venues enable row level security;
alter table public.match_rating_summary enable row level security;
alter table public.match_watch_summary enable row level security;

revoke all on table public.users from anon, authenticated;
grant select on table public.users to anon, authenticated;
grant insert (id, username, avatar_url, bio, favorite_team_id)
  on table public.users to authenticated;
grant update (
  username,
  avatar_url,
  bio,
  favorite_team_id,
  updated_at,
  username_changed_at,
  avatar_changed_at
) on table public.users to authenticated;

revoke all on table public.matches from anon, authenticated;
revoke all on table public.venues from anon, authenticated;
revoke all on table public.match_rating_summary from anon, authenticated;
revoke all on table public.match_watch_summary from anon, authenticated;
grant select on table public.matches to anon, authenticated;
grant select on table public.venues to anon, authenticated;
grant select on table public.match_rating_summary to anon, authenticated;
grant select on table public.match_watch_summary to anon, authenticated;

drop policy if exists "users: insert own row" on public.users;
drop policy if exists "users: own insert" on public.users;
drop policy if exists "users: own update" on public.users;
drop policy if exists "users: public read" on public.users;
drop policy if exists "users: update own row" on public.users;

create policy "users: public read"
  on public.users
  for select
  to anon, authenticated
  using (true);

create policy "users: insert own row"
  on public.users
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "users: update own row"
  on public.users
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "matches: public read" on public.matches;
create policy "matches: public read"
  on public.matches
  for select
  to anon, authenticated
  using (true);

drop policy if exists "venues: public read" on public.venues;
create policy "venues: public read"
  on public.venues
  for select
  to anon, authenticated
  using (true);

drop policy if exists "match_rating_summary: public read"
  on public.match_rating_summary;
create policy "match_rating_summary: public read"
  on public.match_rating_summary
  for select
  to anon, authenticated
  using (true);

drop policy if exists "match_watch_summary: public read"
  on public.match_watch_summary;
create policy "match_watch_summary: public read"
  on public.match_watch_summary
  for select
  to anon, authenticated
  using (true);

-- Public buckets already serve object URLs without a SELECT policy. Restrict
-- Storage API listing and mutations to the signed-in user's UUID folder.
drop policy if exists "Give users authenticated access to folder 1oj01fe_0"
  on storage.objects;
drop policy if exists "Give users authenticated access to folder 1oj01fe_1"
  on storage.objects;
drop policy if exists "Give users authenticated access to folder 1oj01fe_2"
  on storage.objects;
drop policy if exists "avatars: own folder insert" on storage.objects;
drop policy if exists "avatars: own folder update" on storage.objects;
drop policy if exists "avatars: public read" on storage.objects;

create policy "avatars: own folder select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars: own folder insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars: own folder update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars: own folder delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Prevent caller-controlled search paths in every advisor-flagged function.
alter function public.check_prediction_open() set search_path = pg_catalog, public;
alter function public.enforce_daily_points() set search_path = pg_catalog, public;
alter function public.notify_on_comment_like() set search_path = pg_catalog, public;
alter function public.notify_on_follow() set search_path = pg_catalog, public;
alter function public.notify_on_post_like() set search_path = pg_catalog, public;
alter function public.notify_on_post_reply() set search_path = pg_catalog, public;
alter function public.notify_on_reply() set search_path = pg_catalog, public;
alter function public.refresh_comment_likes_count() set search_path = pg_catalog, public;
alter function public.refresh_match_like_summary() set search_path = pg_catalog, public;
alter function public.refresh_match_rating_summary() set search_path = pg_catalog, public;
alter function public.refresh_match_watch_summary() set search_path = pg_catalog, public;
alter function public.refresh_player_rating_summary() set search_path = pg_catalog, public;
alter function public.refresh_post_likes_count() set search_path = pg_catalog, public;
alter function public.set_updated_at() set search_path = pg_catalog, public;
alter function public.update_comment_likes_count() set search_path = pg_catalog, public;
alter function public.search_competitions(text, integer) set search_path = pg_catalog, public;
alter function public.search_players(text, text, integer) set search_path = pg_catalog, public;
alter function public.search_teams(text, integer) set search_path = pg_catalog, public;
alter function public.search_users(text, integer) set search_path = pg_catalog, public;

-- Trigger functions are invoked by their triggers and do not need RPC access.
revoke execute on function public.check_prediction_open() from public, anon, authenticated;
revoke execute on function public.enforce_daily_points() from public, anon, authenticated;
revoke execute on function public.notify_on_comment_like() from public, anon, authenticated;
revoke execute on function public.notify_on_follow() from public, anon, authenticated;
revoke execute on function public.notify_on_post_like() from public, anon, authenticated;
revoke execute on function public.notify_on_post_reply() from public, anon, authenticated;
revoke execute on function public.notify_on_reply() from public, anon, authenticated;
revoke execute on function public.refresh_comment_likes_count() from public, anon, authenticated;
revoke execute on function public.refresh_match_like_summary() from public, anon, authenticated;
revoke execute on function public.refresh_match_rating_summary() from public, anon, authenticated;
revoke execute on function public.refresh_match_watch_summary() from public, anon, authenticated;
revoke execute on function public.refresh_player_rating_summary() from public, anon, authenticated;
revoke execute on function public.refresh_post_likes_count() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.update_comment_likes_count() from public, anon, authenticated;

-- This legacy view is unused by the application. Remove API access and make
-- any future access obey the caller's privileges instead of the view owner's.
alter view public.user_stats set (security_invoker = true);
revoke all on table public.user_stats from anon, authenticated;

commit;
