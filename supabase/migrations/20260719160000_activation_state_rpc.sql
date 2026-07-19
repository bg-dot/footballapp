-- One-round-trip, server-verified activation state.
-- Activation is based on personal value, not a social graph that does not exist at launch.

create or replace function public.get_my_activation_state()
returns table (
  has_favorite_team boolean,
  has_match_activity boolean,
  has_shared_content boolean,
  onboarding_dismissed_at timestamptz,
  activated_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $activation_state$
  select
    users.favorite_team_id is not null,
    exists (
      select 1 from public.user_match_logs
      where user_id = (select auth.uid())
    ) or exists (
      select 1 from public.user_match_ratings
      where user_id = (select auth.uid())
    ),
    exists (
      select 1 from public.posts
      where user_id = (select auth.uid())
    ) or exists (
      select 1 from public.comments
      where user_id = (select auth.uid())
    ),
    users.onboarding_dismissed_at,
    users.activated_at
  from public.users
  where users.id = (select auth.uid());
$activation_state$;

create or replace function public.complete_my_activation()
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $activation_complete$
declare
  caller_id uuid := (select auth.uid());
  completed boolean := false;
begin
  if caller_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  update public.users
  set activated_at = coalesce(activated_at, now())
  where id = caller_id
    and favorite_team_id is not null
    and (
      exists (select 1 from public.user_match_logs where user_id = caller_id)
      or exists (select 1 from public.user_match_ratings where user_id = caller_id)
    )
    and (
      exists (select 1 from public.posts where user_id = caller_id)
      or exists (select 1 from public.comments where user_id = caller_id)
    );
  completed := found;
  return completed;
end;
$activation_complete$;

-- Completion is the only write path for activated_at. Other profile fields
-- retain their existing column-level grants.
revoke update (activated_at) on public.users from authenticated;

revoke all on function public.get_my_activation_state() from public, anon;
revoke all on function public.complete_my_activation() from public, anon;
grant execute on function public.get_my_activation_state() to authenticated;
grant execute on function public.complete_my_activation() to authenticated;
