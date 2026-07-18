-- Official "90X" editorial account support (docs/product-review-roadmap.md
-- P0 0.6). A flag, not a special table — an editorial account is a normal
-- users row with is_editorial = true, so it goes through every existing
-- posting/liking/RLS path unchanged. The flag is read-only from the client
-- (no self-promotion path): only service_role can set it.

alter table public.users add column is_editorial boolean not null default false;

-- Deliberately NOT in the "users: update own row" column grant list from the
-- emergency RLS hardening migration — is_editorial must only ever be set via
-- the service-role seed script, never by a user updating their own profile.
