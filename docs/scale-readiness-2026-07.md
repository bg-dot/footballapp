# Scale readiness review — July 2026

## Current baseline

The product is still pre-launch: there are no real-user events yet. Existing test
profiles stay visible in the Members directory, but their activity is excluded
from homepage social proof and follow suggestions.

The largest database objects are football data, not user data:

| Object | Approximate size / rows | Main risk |
| --- | ---: | --- |
| `bsd_match_data` | 69 MB / 15k rows | large JSONB/TOAST payloads |
| `player_appearances` | 53 MB / 204k rows | scan and index growth |
| `matches` | 11 MB / 18k rows | schedule/feed reads |
| `players` | 7.8 MB / 10k rows | directory/search sorting |

## Changes applied

- Added missing foreign-key indexes for lists, appearances, players, standings,
  attended-with relationships and player ratings.
- Added an appearances-order index for player directory reads.
- Added a popularity access index and a service-role-only RPC that counts only
  real-user watch logs.
- Added feed API rate limiting (60 requests/minute/caller) and private no-store
  responses.
- Cached real-user popularity for five minutes.
- Corrected Following/Discover behavior for new accounts.
- Kept test profiles discoverable while excluding test/editorial activity from
  ranking and suggestions.
- Added unique canonical metadata for the core public routes.
- Aligned web/mobile signup checks with database constraints.

## Growth risks and thresholds

### 0–10k monthly active users

The current Next.js + Supabase design is sufficient if query plans remain
indexed. Monitor p95 server response time, database CPU, cache hit ratio,
function duration, error rate and table growth weekly. Treat p95 > 800 ms,
database CPU > 70% for 15 minutes, or error rate > 1% as investigation triggers.

### 10k–100k monthly active users

Move feed fan-out/ranking into bounded RPCs or materialized aggregates; avoid
fetching candidate rows into application memory. Use cursor pagination
everywhere. Add shared rate limiting only if abuse or multi-instance variance
becomes material; do not add a paid dependency before evidence warrants it.
Partition or archive analytics and expired operational rows by retention window.

### 100k+ monthly active users

Separate hot social data from cold match-provider payloads. Archive historical
`bsd_match_data` JSONB, precompute popular/trending windows, introduce background
jobs for fan-out and notification work, and load-test authenticated feed/write
paths before capacity changes.

## Storage policy

Do not delete football history based on the current pre-launch sample. First
archive cold raw provider payloads when storage approaches 70% of the plan
limit. Direct messages remain ciphertext and are physically deleted by the
existing five-minute cleanup job after their 24-hour expiry.

## Deferred work

- Rewrite the 41 remaining `auth.uid()` RLS policies explicitly, table by table.
  A broad dynamic rewrite was intentionally rejected because its blast radius is
  disproportionate before launch.
- Consolidate duplicate permissive policies only after a per-table authorization
  test suite exists.
- Do not remove the 59 “unused” indexes yet: zero real traffic makes that advisor
  signal statistically meaningless.
- Enable leaked-password protection when the Supabase plan/launch policy permits.
- Move `pg_trgm` out of `public` during a planned maintenance migration.

## Launch measurement

Use activation cohorts, not the existing test data. The first useful cohort
metrics are signup completion, favorite-team selection, first match log, first
follow, first post/review, day-1 return and day-7 return. Make product decisions
only after enough real users have had the same onboarding version.

Deployment note: production verification was rerun after the July readiness
changes; this sentence intentionally contains no runtime or product behavior.
