-- Backs the activation checklist card (docs/product-review-roadmap.md P0
-- 0.3): onboarding_dismissed_at lets a user close the card early,
-- activated_at is set once (by the client, RLS-scoped to its own row) the
-- moment all steps are complete, so activation_completed only fires once per
-- user instead of on every feed visit.

alter table public.users add column onboarding_dismissed_at timestamptz;
alter table public.users add column activated_at timestamptz;

-- Column-level grants are additive in Postgres — this does not replace the
-- existing grant list from the emergency RLS hardening migration, it adds
-- these two columns to it. RLS's existing "users: update own row" policy
-- already covers the row-ownership check.
grant update (onboarding_dismissed_at, activated_at) on table public.users to authenticated;
