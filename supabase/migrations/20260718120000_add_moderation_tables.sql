-- Moderation primitives: block, mute, report. None of this existed before —
-- a single bad-faith account could otherwise spam the feed, harass users via
-- follows/replies, or post abusive content with no user-side recourse.
--
-- blocked_users / muted_users are intentionally NOT publicly readable (unlike
-- user_follows): who you've blocked or muted is private, otherwise the list
-- itself becomes a harassment map. reports has no client-facing select policy
-- at all — only service_role (admin review) reads it, mirroring how
-- notifications can only ever be written by triggers, never read by anyone
-- but the recipient.

create table public.blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.users(id) on delete cascade,
  blocked_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint blocked_users_no_self check (blocker_id <> blocked_id),
  unique (blocker_id, blocked_id)
);

create table public.muted_users (
  id uuid primary key default gen_random_uuid(),
  muter_id uuid not null references public.users(id) on delete cascade,
  muted_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint muted_users_no_self check (muter_id <> muted_id),
  unique (muter_id, muted_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.users(id) on delete cascade,
  target_type text not null check (target_type in ('user', 'post', 'comment')),
  target_id uuid not null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  detail text check (char_length(detail) <= 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.users(id) on delete set null
);

create index blocked_users_blocker_idx on public.blocked_users (blocker_id);
create index blocked_users_blocked_idx on public.blocked_users (blocked_id);
create index muted_users_muter_idx on public.muted_users (muter_id);
create index muted_users_muted_idx on public.muted_users (muted_id);
create index reports_target_idx on public.reports (target_type, target_id);
create index reports_open_idx on public.reports (created_at desc) where status = 'open';

-- Blocking someone severs any existing follow relationship in both
-- directions atomically — a blocked follower shouldn't keep seeing you in
-- their following feed, and you shouldn't keep seeing them in yours.
create or replace function public.enforce_block_unfollow()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.user_follows
  where (follower_id = new.blocker_id and following_id = new.blocked_id)
     or (follower_id = new.blocked_id and following_id = new.blocker_id);
  return new;
end;
$$;

revoke all on function public.enforce_block_unfollow() from public, anon, authenticated;

drop trigger if exists trg_block_unfollow on public.blocked_users;
create trigger trg_block_unfollow
after insert on public.blocked_users
for each row execute function public.enforce_block_unfollow();

alter table public.blocked_users enable row level security;
alter table public.muted_users enable row level security;
alter table public.reports enable row level security;

drop policy if exists "blocked users: own read" on public.blocked_users;
create policy "blocked users: own read"
on public.blocked_users for select to authenticated
using ((select auth.uid()) = blocker_id);

drop policy if exists "blocked users: insert own" on public.blocked_users;
create policy "blocked users: insert own"
on public.blocked_users for insert to authenticated
with check ((select auth.uid()) = blocker_id);

drop policy if exists "blocked users: delete own" on public.blocked_users;
create policy "blocked users: delete own"
on public.blocked_users for delete to authenticated
using ((select auth.uid()) = blocker_id);

drop policy if exists "muted users: own read" on public.muted_users;
create policy "muted users: own read"
on public.muted_users for select to authenticated
using ((select auth.uid()) = muter_id);

drop policy if exists "muted users: insert own" on public.muted_users;
create policy "muted users: insert own"
on public.muted_users for insert to authenticated
with check ((select auth.uid()) = muter_id);

drop policy if exists "muted users: delete own" on public.muted_users;
create policy "muted users: delete own"
on public.muted_users for delete to authenticated
using ((select auth.uid()) = muter_id);

drop policy if exists "reports: insert own" on public.reports;
create policy "reports: insert own"
on public.reports for insert to authenticated
with check ((select auth.uid()) = reporter_id);

revoke all on public.blocked_users from anon;
revoke all on public.muted_users from anon;
revoke all on public.reports from anon;
revoke all on public.blocked_users from authenticated;
revoke all on public.muted_users from authenticated;
revoke all on public.reports from authenticated;

grant select, insert, delete on public.blocked_users to authenticated;
grant select, insert, delete on public.muted_users to authenticated;
grant insert on public.reports to authenticated;

grant all on public.blocked_users to service_role;
grant all on public.muted_users to service_role;
grant all on public.reports to service_role;
