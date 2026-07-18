-- Canonical, transactional favorite-match profile showcase.
-- Replaces the hand-applied scripts/migrate-favorite-matches.sql file.

create table if not exists public.user_favorite_matches (
  user_id uuid not null references public.users(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  position smallint not null check (position between 1 and 4),
  created_at timestamptz not null default now(),
  primary key (user_id, position),
  unique (user_id, match_id)
);

create index if not exists user_favorite_matches_match_idx
  on public.user_favorite_matches (match_id);

alter table public.user_favorite_matches enable row level security;

drop policy if exists "favorite matches: public read" on public.user_favorite_matches;
create policy "favorite matches: public read"
on public.user_favorite_matches for select
using (true);

drop policy if exists "favorite matches: owner insert" on public.user_favorite_matches;
create policy "favorite matches: owner insert"
on public.user_favorite_matches for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "favorite matches: owner delete" on public.user_favorite_matches;
create policy "favorite matches: owner delete"
on public.user_favorite_matches for delete to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.user_favorite_matches from anon, authenticated;
grant select on public.user_favorite_matches to anon, authenticated;
grant insert, delete on public.user_favorite_matches to authenticated;
grant all on public.user_favorite_matches to service_role;

create or replace function public.replace_my_favorite_matches(p_match_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if coalesce(array_length(p_match_ids, 1), 0) > 4 then
    raise exception 'at most four favorite matches are allowed' using errcode = '22023';
  end if;
  if (
    select count(*) <> count(distinct item.match_id)
    from unnest(coalesce(p_match_ids, array[]::uuid[])) as item(match_id)
  ) then
    raise exception 'favorite matches must be unique' using errcode = '22023';
  end if;

  delete from public.user_favorite_matches where user_id = v_user_id;

  insert into public.user_favorite_matches (user_id, match_id, position)
  select v_user_id, item.match_id, item.ordinality::smallint
  from unnest(coalesce(p_match_ids, array[]::uuid[])) with ordinality as item(match_id, ordinality);
end;
$$;

revoke all on function public.replace_my_favorite_matches(uuid[]) from public, anon;
grant execute on function public.replace_my_favorite_matches(uuid[]) to authenticated;
