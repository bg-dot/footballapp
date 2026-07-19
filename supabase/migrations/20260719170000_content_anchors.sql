-- Exact football context posts: immutable, allow-listed snapshots tied to a post.
-- Provider payloads remain in bsd_match_data; anchors store at most 2 KiB of
-- normalized data captured at posting time.

create table public.content_anchors (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.posts(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  kind text not null,
  source_key text,
  player_id uuid references public.players(id) on delete restrict,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  constraint content_anchors_kind_check
    check (kind in ('match_stat', 'lineup_player')),
  constraint content_anchors_shape_check
    check (
      (kind = 'match_stat' and source_key is not null and player_id is null)
      or
      (kind = 'lineup_player' and source_key is null and player_id is not null)
    ),
  constraint content_anchors_source_key_length
    check (source_key is null or char_length(source_key) between 1 and 80),
  constraint content_anchors_snapshot_object
    check (jsonb_typeof(snapshot) = 'object'),
  constraint content_anchors_snapshot_size
    check (pg_column_size(snapshot) <= 2048)
);

create index content_anchors_match_kind_created_idx
  on public.content_anchors (match_id, kind, created_at desc);

alter table public.content_anchors enable row level security;

grant select on public.content_anchors to anon, authenticated;
revoke insert, update, delete on public.content_anchors from anon, authenticated;

create policy "content anchors: readable with post"
on public.content_anchors for select
using (
  exists (
    select 1
    from public.posts parent
    where parent.id = content_anchors.post_id
  )
);

create or replace function public.get_match_anchor_options(p_match_id uuid)
returns table (
  kind text,
  source_key text,
  player_id uuid,
  label text,
  detail text
)
language plpgsql
stable
security definer
set search_path = ''
as $anchor_options$
declare
  caller_id uuid := (select auth.uid());
  stats_root jsonb;
begin
  if caller_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not exists (select 1 from public.matches where id = p_match_id) then
    raise exception 'match not found' using errcode = '22023';
  end if;

  select
    case
      when jsonb_typeof(data.stats -> 'home') = 'object'
       and jsonb_typeof(data.stats -> 'away') = 'object'
        then data.stats
      when jsonb_typeof(data.stats -> 'stats' -> 'home') = 'object'
       and jsonb_typeof(data.stats -> 'stats' -> 'away') = 'object'
        then data.stats -> 'stats'
      else null
    end
  into stats_root
  from public.bsd_match_data data
  where data.match_id = p_match_id;

  if stats_root is not null then
    return query
    select
      'match_stat'::text,
      home_stat.key::text,
      null::uuid,
      initcap(replace(replace(home_stat.key, '_', ' '), '-', ' '))::text,
      concat(home_stat.value #>> '{}', ' – ', away_stat.value #>> '{}')::text
    from jsonb_each(stats_root -> 'home') home_stat
    join jsonb_each(stats_root -> 'away') away_stat using (key)
    where jsonb_typeof(home_stat.value) in ('number', 'string')
      and jsonb_typeof(away_stat.value) in ('number', 'string')
      and char_length(home_stat.key) between 1 and 80
    order by home_stat.key;
  end if;

  return query
  select
    'lineup_player'::text,
    null::text,
    appearance.player_id,
    player.name,
    concat_ws(
      ' · ',
      team.name,
      nullif(appearance.position, ''),
      case when appearance.jersey_number is not null
        then '#' || appearance.jersey_number::text
        else null
      end
    )::text
  from public.player_appearances appearance
  join public.players player on player.id = appearance.player_id
  join public.matches match_row on match_row.id = appearance.match_id
  left join public.teams team on team.id = appearance.team_id
  where appearance.match_id = p_match_id
    and appearance.team_id in (match_row.home_team_id, match_row.away_team_id)
  order by appearance.started desc, team.name nulls last, appearance.jersey_number nulls last, player.name;
end;
$anchor_options$;

revoke all on function public.get_match_anchor_options(uuid)
  from public, anon;
grant execute on function public.get_match_anchor_options(uuid)
  to authenticated;

create or replace function public.create_post_with_anchor(
  p_body text,
  p_match_id uuid,
  p_parent_id uuid,
  p_match_reference text,
  p_anchor_kind text,
  p_anchor_source_key text,
  p_anchor_player_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $create_context_post$
declare
  caller_id uuid := (select auth.uid());
  created_post public.posts;
  stats_root jsonb;
  home_value jsonb;
  away_value jsonb;
  anchor_snapshot jsonb;
  home_name text;
  away_name text;
  player_name text;
  team_name text;
  appearance_position text;
  appearance_number integer;
  appearance_started boolean;
  created_anchor public.content_anchors;
begin
  if caller_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  p_body := trim(coalesce(p_body, ''));
  if p_body = '' or char_length(p_body) > 280 then
    raise exception 'post body must contain 1 to 280 characters' using errcode = '22023';
  end if;

  if p_match_reference is not null
    and p_match_reference not in ('stats', 'lineups') then
    raise exception 'invalid match reference' using errcode = '22023';
  end if;

  if p_parent_id is not null then
    if p_match_id is not null or p_match_reference is not null or p_anchor_kind is not null then
      raise exception 'replies cannot contain match context' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.posts parent
      where parent.id = p_parent_id and parent.parent_id is null
    ) then
      raise exception 'invalid parent post' using errcode = '22023';
    end if;
  end if;

  if p_match_id is not null
    and not exists (select 1 from public.matches where id = p_match_id) then
    raise exception 'invalid match' using errcode = '22023';
  end if;

  if p_match_reference is not null and p_match_id is null then
    raise exception 'match reference requires a match' using errcode = '22023';
  end if;

  if p_anchor_kind is not null then
    if p_parent_id is not null or p_match_id is null then
      raise exception 'anchor requires a tagged top-level post' using errcode = '22023';
    end if;
    if p_anchor_kind not in ('match_stat', 'lineup_player') then
      raise exception 'invalid anchor kind' using errcode = '22023';
    end if;
  elsif p_anchor_source_key is not null or p_anchor_player_id is not null then
    raise exception 'anchor fields require an anchor kind' using errcode = '22023';
  end if;

  if p_anchor_kind = 'match_stat' then
    if p_anchor_source_key is null
      or char_length(p_anchor_source_key) not between 1 and 80
      or p_anchor_player_id is not null then
      raise exception 'invalid stat anchor' using errcode = '22023';
    end if;

    select
      case
        when jsonb_typeof(data.stats -> 'home') = 'object'
         and jsonb_typeof(data.stats -> 'away') = 'object'
          then data.stats
        when jsonb_typeof(data.stats -> 'stats' -> 'home') = 'object'
         and jsonb_typeof(data.stats -> 'stats' -> 'away') = 'object'
          then data.stats -> 'stats'
        else null
      end
    into stats_root
    from public.bsd_match_data data
    where data.match_id = p_match_id;

    home_value := stats_root -> 'home' -> p_anchor_source_key;
    away_value := stats_root -> 'away' -> p_anchor_source_key;
    if jsonb_typeof(home_value) not in ('number', 'string')
      or jsonb_typeof(away_value) not in ('number', 'string') then
      raise exception 'stat does not belong to match' using errcode = '22023';
    end if;

    select home_team.name, away_team.name
    into home_name, away_name
    from public.matches match_row
    join public.teams home_team on home_team.id = match_row.home_team_id
    join public.teams away_team on away_team.id = match_row.away_team_id
    where match_row.id = p_match_id;

    anchor_snapshot := jsonb_build_object(
      'label', initcap(replace(replace(p_anchor_source_key, '_', ' '), '-', ' ')),
      'home', home_value,
      'away', away_value,
      'home_team', home_name,
      'away_team', away_name,
      'captured_at', clock_timestamp()
    );
    p_match_reference := 'stats';
  elsif p_anchor_kind = 'lineup_player' then
    if p_anchor_player_id is null or p_anchor_source_key is not null then
      raise exception 'invalid lineup player anchor' using errcode = '22023';
    end if;

    select
      player.name,
      team.name,
      appearance.position,
      appearance.jersey_number,
      appearance.started
    into
      player_name,
      team_name,
      appearance_position,
      appearance_number,
      appearance_started
    from public.player_appearances appearance
    join public.players player on player.id = appearance.player_id
    join public.matches match_row on match_row.id = appearance.match_id
    left join public.teams team on team.id = appearance.team_id
    where appearance.match_id = p_match_id
      and appearance.player_id = p_anchor_player_id
      and appearance.team_id in (match_row.home_team_id, match_row.away_team_id);

    if player_name is null then
      raise exception 'player does not belong to match lineup' using errcode = '22023';
    end if;

    anchor_snapshot := jsonb_strip_nulls(jsonb_build_object(
      'player', player_name,
      'team', team_name,
      'position', appearance_position,
      'number', appearance_number,
      'started', appearance_started,
      'captured_at', clock_timestamp()
    ));
    p_match_reference := 'lineups';
  end if;

  insert into public.posts (
    user_id,
    body,
    match_id,
    parent_id,
    match_reference
  )
  values (
    caller_id,
    p_body,
    p_match_id,
    p_parent_id,
    p_match_reference
  )
  returning * into created_post;

  if p_anchor_kind is not null then
    insert into public.content_anchors (
      post_id,
      match_id,
      kind,
      source_key,
      player_id,
      snapshot
    )
    values (
      created_post.id,
      p_match_id,
      p_anchor_kind,
      p_anchor_source_key,
      p_anchor_player_id,
      anchor_snapshot
    )
    returning * into created_anchor;
  end if;

  return jsonb_build_object(
    'post', to_jsonb(created_post),
    'anchor', case
      when created_anchor.id is null then null
      else to_jsonb(created_anchor)
    end
  );
end;
$create_context_post$;

revoke all on function public.create_post_with_anchor(
  text, uuid, uuid, text, text, text, uuid
) from public, anon;
grant execute on function public.create_post_with_anchor(
  text, uuid, uuid, text, text, text, uuid
) to authenticated;
