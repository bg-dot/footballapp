-- Launch-readiness enforcement and first-party measurement hygiene.

-- Existing accounts predate the public beta and are test fixtures. Future
-- signups default to real users; reports exclude test and editorial accounts.
alter table public.users
  add column if not exists is_test boolean not null default false;

update public.users
set is_test = true
where created_at < timestamp with time zone '2026-07-18 20:00:00+00';

alter table public.analytics_events
  drop constraint if exists analytics_events_known_event;
alter table public.analytics_events
  add constraint analytics_events_known_event check (event in (
    'signup_completed','first_log','log_match','rate_match','comment_added',
    'daily_played','prediction_made','share_clicked','follow_user',
    'post_created','post_replied','landing_viewed','signup_started',
    'favorite_team_selected','first_follow_completed','feed_viewed',
    'activation_completed','notification_opened','reply_received',
    'composer_opened','match_tagged','post_detail_opened','daily_game_viewed'
  ));

-- Blocking is enforced below the UI. It prevents a blocked pair from
-- recreating a follow or sending a new direct message in either direction.
create or replace function public.reject_blocked_interaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.blocked_users
    where (blocker_id = new.sender_id and blocked_id = new.recipient_id)
       or (blocker_id = new.recipient_id and blocked_id = new.sender_id)
  ) then
    raise exception 'interaction blocked' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.reject_blocked_interaction() from public, anon, authenticated;

drop trigger if exists direct_messages_reject_blocked on public.direct_messages;
create trigger direct_messages_reject_blocked
before insert on public.direct_messages
for each row execute function public.reject_blocked_interaction();

create or replace function public.reject_blocked_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.blocked_users
    where (blocker_id = new.follower_id and blocked_id = new.following_id)
       or (blocker_id = new.following_id and blocked_id = new.follower_id)
  ) then
    raise exception 'follow blocked' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.reject_blocked_follow() from public, anon, authenticated;

drop trigger if exists user_follows_reject_blocked on public.user_follows;
create trigger user_follows_reject_blocked
before insert on public.user_follows
for each row execute function public.reject_blocked_follow();

-- Expired rows are already unreadable at exactly 24 hours through RLS and
-- application filters. Remove ciphertext physically within at most 5 minutes.
do $$
declare
  existing_job bigint;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'delete-expired-direct-messages'
  loop
    perform cron.unschedule(existing_job);
  end loop;
end;
$$;
select cron.schedule(
  'delete-expired-direct-messages',
  '*/5 * * * *',
  $$delete from public.direct_messages where expires_at <= now()$$
);

-- Indexes directly used by follower counts and match/profile lookups.
create index if not exists user_follows_following_idx
  on public.user_follows (following_id);
create index if not exists user_match_ratings_match_idx
  on public.user_match_ratings (match_id);
create index if not exists user_match_watchlist_match_idx
  on public.user_match_watchlist (match_id);
create index if not exists users_favorite_team_idx
  on public.users (favorite_team_id)
  where favorite_team_id is not null;

drop index if exists public.idx_matches_kickoff;
