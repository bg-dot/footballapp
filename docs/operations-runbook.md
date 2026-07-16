# Operations and Recovery Runbook

This runbook intentionally uses the existing free Supabase project and free
GitHub/Vercel capabilities. Creating a second paid Supabase project is not part
of the operating model.

## Release gates

Every pull request must pass:

1. web lint;
2. TypeScript checks for web and mobile;
3. unit tests;
4. a production Next.js build with non-production placeholder credentials;
5. production-dependency audit;
6. repository-history secret scan;
7. Vercel preview build.

Never place production Supabase credentials in pull-request build steps.

## Database changes

- `supabase/migrations/` is the canonical production migration history.
- Migration filenames use UTC `YYYYMMDDHHMMSS_description.sql`.
- Apply each production DDL change through the Supabase migration workflow.
- Run `npm run check:migrations` before opening a pull request.
- After applying DDL, compare repository versions with the Supabase migration
  list and run both security and performance advisors.
- Legacy `scripts/migrate*.sql` files are historical inputs, not proof that a
  migration was applied.

Before any destructive DDL, make a logical backup with `pg_dump` using a
direct database connection obtained from the Supabase dashboard. Store the dump
encrypted and outside the repository. Never commit database passwords or dumps.

## Restore rehearsal

At least quarterly, or before a high-risk migration:

1. create a local Supabase/Postgres environment;
2. restore the latest logical dump into the local database;
3. apply any migrations created after the dump;
4. compare critical table counts and constraints;
5. exercise login-independent public reads and RLS tests;
6. record duration, failures, and corrective actions.

A backup is not considered usable until this rehearsal succeeds.

## Deployment incident

1. Check the latest Vercel deployment and runtime error logs.
2. If the incident began with a deployment, promote the last known-good
   deployment or revert through a new Git commit.
3. Verify Home, search suggestions, login, and a protected route.
4. Confirm public pages still return CDN/ISR hits.
5. Open an incident issue containing timestamps, impact, cause, and recovery.

## Sync incident

Scheduled sync steps fail closed. A failed schedule opens a
`[sync-health]` GitHub issue containing the Actions run URL. Recovery closes
the matching issue automatically.

For a failure:

1. inspect the failed Actions step without printing secrets;
2. distinguish provider quota/authentication errors from database errors;
3. rerun only the affected mode with `workflow_dispatch`;
4. verify recent fixtures/results/standings in the application;
5. do not disable the alert or add `continue-on-error`.

## Database or Auth incident

1. Stop automated writers by disabling the sync workflow if writes could worsen
   corruption.
2. Preserve logs and take a fresh logical dump when safe.
3. Prefer a forward corrective migration; do not edit production tables by hand
   without recording equivalent migration SQL.
4. Re-run Supabase security and performance advisors.
5. Verify anonymous reads, authenticated writes, ownership checks, OAuth
   callback validation, and Storage access.
6. Re-enable writers only after row counts and critical flows are healthy.

## Secret incident

1. Revoke or rotate the exposed credential immediately.
2. Update GitHub/Vercel environment values without exposing the replacement in
   logs or commits.
3. Redeploy or rerun affected workloads.
4. Review access logs and the secret scan.
5. Removing a secret from the latest commit is insufficient; rewrite history
   only with an explicit, coordinated incident plan.
