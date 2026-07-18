-- Scale-readiness indexes, truthful social proof and RLS init-plan optimization.

create index if not exists list_entries_match_id_idx on public.list_entries (match_id);
create index if not exists lists_user_id_idx on public.lists (user_id);
create index if not exists player_appearances_team_id_idx on public.player_appearances (team_id);
create index if not exists players_current_team_id_idx on public.players (current_team_id)
  where current_team_id is not null;
create index if not exists standings_team_id_idx on public.standings (team_id);
create index if not exists user_match_logs_attended_with_idx on public.user_match_logs (attended_with_user_id)
  where attended_with_user_id is not null;
create index if not exists user_player_ratings_player_id_idx on public.user_player_ratings (player_id);
create index if not exists players_appearances_desc_idx on public.players (appearances desc, id);
create index if not exists user_match_logs_popularity_idx
  on public.user_match_logs (watched_at desc, match_id, user_id);

create or replace function public.get_popular_real_match_ids(
  p_limit integer default 6,
  p_days integer default 7
)
returns table (match_id uuid, watcher_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select logs.match_id, count(distinct logs.user_id)::bigint
  from public.user_match_logs logs
  join public.users users on users.id = logs.user_id
  where users.is_test = false
    and users.is_editorial = false
    and logs.watched_at >= now() - make_interval(days => greatest(1, least(p_days, 90)))
  group by logs.match_id
  order by count(distinct logs.user_id) desc, max(logs.watched_at) desc
  limit greatest(1, least(p_limit, 24));
$$;

revoke all on function public.get_popular_real_match_ids(integer, integer)
  from public, anon, authenticated;
grant execute on function public.get_popular_real_match_ids(integer, integer)
  to service_role;

-- Avoid re-evaluating auth.uid() once per row. Policy semantics are unchanged.
do $$
declare
  policy_row record;
  using_expression text;
  check_expression text;
  clauses text;
begin
  for policy_row in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') like '%auth.uid()%'
        or coalesce(with_check, '') like '%auth.uid()%'
      )
      and (
        coalesce(qual, '') not like '%SELECT auth.uid()%'
        or coalesce(with_check, '') not like '%SELECT auth.uid()%'
      )
  loop
    using_expression := case when policy_row.qual is null then null
      else replace(policy_row.qual, 'auth.uid()', '( SELECT auth.uid() AS uid)') end;
    check_expression := case when policy_row.with_check is null then null
      else replace(policy_row.with_check, 'auth.uid()', '( SELECT auth.uid() AS uid)') end;
    clauses := '';
    if using_expression is not null then clauses := clauses || ' using (' || using_expression || ')'; end if;
    if check_expression is not null then clauses := clauses || ' with check (' || check_expression || ')'; end if;
    execute format(
      'alter policy %I on %I.%I%s',
      policy_row.policyname, policy_row.schemaname, policy_row.tablename, clauses
    );
  end loop;
end
$$;
