-- Bound storage growth, repair the public list relationship, and retain only
-- the raw analytics window needed for launch decisions.

-- user_lists historically referenced auth.users directly. PostgREST therefore
-- could not embed the public profile row used by the homepage.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_lists_user_profile_fkey'
      and conrelid = 'public.user_lists'::regclass
  ) then
    alter table public.user_lists
      add constraint user_lists_user_profile_fkey
      foreign key (user_id) references public.users(id)
      on delete cascade not valid;
  end if;
end;
$$;

alter table public.user_lists
  validate constraint user_lists_user_profile_fkey;

-- Private list children must follow the parent list's visibility. The previous
-- public-read policies exposed match membership and like activity for a list
-- whose UUID was guessed.
drop policy if exists "list_matches: public read" on public.user_list_matches;
create policy "list_matches: visible list read"
on public.user_list_matches for select
using (
  exists (
    select 1 from public.user_lists parent
    where parent.id = user_list_matches.list_id
      and (parent.is_public or parent.user_id = (select auth.uid()))
  )
);

drop policy if exists "list_likes: public read" on public.list_likes;
create policy "list_likes: visible list read"
on public.list_likes for select
using (
  exists (
    select 1 from public.user_lists parent
    where parent.id = list_likes.list_id
      and (parent.is_public or parent.user_id = (select auth.uid()))
  )
);

drop policy if exists "list_likes: owner insert" on public.list_likes;
create policy "list_likes: visible list insert"
on public.list_likes for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.user_lists parent
    where parent.id = list_likes.list_id
      and (parent.is_public or parent.user_id = (select auth.uid()))
  )
);

alter view if exists public.list_match_counts set (security_invoker = true);
alter view if exists public.list_like_counts set (security_invoker = true);

-- Public buckets make downloads public, not writes. Keep direct authenticated
-- uploads for the web onboarding and mobile client, but make the cost envelope
-- finite: three known names per user, 2 MiB each, image MIME types only.
update storage.buckets
set file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']::text[]
where id = 'avatars';

drop policy if exists "avatars: own folder insert" on storage.objects;
drop policy if exists "avatars: own folder update" on storage.objects;
drop policy if exists "avatars: own folder delete" on storage.objects;
drop policy if exists "avatars: own folder select" on storage.objects;

create policy "avatars: exact own avatar insert"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and name = any (array[
    (select auth.uid())::text || '/avatar.jpg',
    (select auth.uid())::text || '/avatar.png',
    (select auth.uid())::text || '/avatar.webp'
  ])
);

create policy "avatars: exact own avatar select"
on storage.objects for select to authenticated
using (
  bucket_id = 'avatars'
  and name = any (array[
    (select auth.uid())::text || '/avatar.jpg',
    (select auth.uid())::text || '/avatar.png',
    (select auth.uid())::text || '/avatar.webp'
  ])
);

create policy "avatars: exact own avatar update"
on storage.objects for update to authenticated
using (
  bucket_id = 'avatars'
  and name = any (array[
    (select auth.uid())::text || '/avatar.jpg',
    (select auth.uid())::text || '/avatar.png',
    (select auth.uid())::text || '/avatar.webp'
  ])
)
with check (
  bucket_id = 'avatars'
  and name = any (array[
    (select auth.uid())::text || '/avatar.jpg',
    (select auth.uid())::text || '/avatar.png',
    (select auth.uid())::text || '/avatar.webp'
  ])
);

create policy "avatars: exact own avatar delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'avatars'
  and name = any (array[
    (select auth.uid())::text || '/avatar.jpg',
    (select auth.uid())::text || '/avatar.png',
    (select auth.uid())::text || '/avatar.webp'
  ])
);

-- Raw product events are useful for debugging and funnel reconstruction, but
-- become an unbounded cost without retention. Preserve daily counts forever,
-- retain raw rows for 30 days, and delete in a bounded batch.
create table if not exists public.analytics_daily (
  day date not null,
  event text not null,
  total_count bigint not null,
  unique_users bigint not null,
  primary key (day, event)
);

alter table public.analytics_daily enable row level security;
revoke all on public.analytics_daily from anon, authenticated;
grant all on public.analytics_daily to service_role;

create index if not exists analytics_events_created_idx
  on public.analytics_events (created_at);

create or replace function public.rollup_and_purge_analytics_events()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.analytics_daily (day, event, total_count, unique_users)
  select
    (event_row.created_at at time zone 'UTC')::date,
    event_row.event,
    count(*),
    count(distinct event_row.user_id)
  from public.analytics_events event_row
  left join public.users actor on actor.id = event_row.user_id
  where event_row.created_at >= current_date - interval '29 days'
    and event_row.created_at < current_date
    and (event_row.user_id is null or actor.is_test = false)
  group by 1, 2
  on conflict (day, event) do update
  set total_count = excluded.total_count,
      unique_users = excluded.unique_users;

  delete from public.analytics_events
  where id in (
    select id
    from public.analytics_events
    where created_at < now() - interval '30 days'
    order by created_at
    limit 200000
  );
end;
$$;

revoke all on function public.rollup_and_purge_analytics_events()
  from public, anon, authenticated;

do $$
declare
  existing_job bigint;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'rollup-and-purge-analytics'
  loop
    perform cron.unschedule(existing_job);
  end loop;
end;
$$;

select cron.schedule(
  'rollup-and-purge-analytics',
  '17 3 * * *',
  $$select public.rollup_and_purge_analytics_events()$$
);
