-- Queryable activation-funnel event log. lib/analytics.ts fires events into
-- Vercel Analytics (dashboard-only, not queryable from the app) *and* here
-- via /api/track, so a signup -> activation funnel can actually be computed
-- instead of eyeballing a chart. Insert-only from the server (the API route
-- uses the admin client); no client policy exists at all, matching the
-- reports table — this is operator/analyst data, not user data.

create table public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  event text not null,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index analytics_events_event_created_idx on public.analytics_events (event, created_at desc);
create index analytics_events_user_idx on public.analytics_events (user_id) where user_id is not null;

alter table public.analytics_events enable row level security;

revoke all on public.analytics_events from anon;
revoke all on public.analytics_events from authenticated;
grant all on public.analytics_events to service_role;
