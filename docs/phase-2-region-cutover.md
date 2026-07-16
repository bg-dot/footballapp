# Phase 2 — Region Cutover Runbook

## Current topology

- Vercel production functions: `iad1` (Washington, D.C.)
- Supabase project `kfefvswjpwwvkmopelul`: `ap-northeast-1` (Tokyo)
- Primary audience: Türkiye and Europe

Every uncached server-side database request currently crosses the Pacific. The
phase-2 branch temporarily sets Vercel Functions to `hnd1` so application and
database compute are colocated while the permanent European migration is
prepared.

## Target topology

- Supabase: `eu-central-1` (Frankfurt)
- Vercel Functions: `fra1`
- Public static/ISR content: Vercel's global CDN

A Supabase project cannot change region in place. The permanent move requires a
new project, database/auth restore, Storage copy, configuration parity, and an
environment-variable cutover.

## Preconditions

1. Confirm the Supabase organization and any new-project cost.
2. Create the Frankfurt project without changing production traffic.
3. Record source row counts, schema objects, extensions, policies, functions,
   triggers, Auth providers, redirect URLs, SMTP settings, Storage buckets,
   Realtime publications, cron jobs, webhooks, and Edge Functions.
4. Obtain database connection credentials for both projects.
5. Copy the existing JWT secret if uninterrupted sessions are required.
6. Configure Google OAuth client ID/secret and add the new callback URL.
7. Choose a short write-free maintenance window for the final delta/cutover.

## Migration sequence

1. Export roles, schema, and data with the Supabase CLI/pg_dump.
2. Restore into Frankfurt with `ON_ERROR_STOP=1` and a single transaction.
3. Copy Storage bucket definitions and objects.
4. Apply repository migrations and compare schema/advisor output.
5. Validate table row counts, checksums for critical tables, foreign keys,
   RLS/grants, Auth users/identities, avatars, and search RPCs.
6. Deploy a protected Vercel preview using the Frankfurt project variables.
7. Run smoke tests and the staged k6 test against the preview.
8. Pause sync writers, take/apply the final delta, and update Vercel production
   variables atomically.
9. Change `vercel.json` from `hnd1` to `fra1`, deploy, and verify.
10. Keep the Tokyo project read-only for the rollback window; do not delete it
    until production verification and backups are complete.

## Rollback

If Auth, row-count, Storage, or error-rate checks fail, restore the previous
Vercel environment-variable values and redeploy. Resume writers against Tokyo.
No source project deletion is part of the cutover.

## Capacity-test gates

Use `tests/load/public-read.js` in stages. Do not jump directly to 5,000 VUs.

```bash
k6 run -e BASE_URL=https://preview.example -e MAX_VUS=25 tests/load/public-read.js
k6 run -e BASE_URL=https://preview.example -e MAX_VUS=250 tests/load/public-read.js
k6 run -e BASE_URL=https://preview.example -e MAX_VUS=1000 tests/load/public-read.js
k6 run -e BASE_URL=https://preview.example -e MAX_VUS=5000 tests/load/public-read.js
```

Proceed to the next stage only when error rate is below 1%, p95 is below 1.5 s,
p99 is below 3 s, Supabase has no connection saturation, and Vercel has no
material 5xx/runtime-error increase.
