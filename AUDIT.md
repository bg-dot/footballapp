# Production Readiness Audit — 90X / FootLog

_Next.js 16.2 · React 19 · Supabase (Postgres + Auth + Storage) · Tailwind 4_

This document is the deliverable of a full-stack audit (architecture, security,
performance, scalability, code quality, testing). It reflects the codebase as
reviewed, not a template. The application is **mature and unusually
security-conscious** for its size — the findings below are refinements on a
solid base, not a rescue.

The changes shipped alongside this report are deliberately small and
non-breaking (see [What was changed](#what-was-changed-in-this-pass)). Larger
items are left as clearly-scoped recommendations so nothing gets changed blind.

---

## Scores (0–10)

| Dimension            | Score | One-line rationale |
|----------------------|:-----:|--------------------|
| Architecture         | 8     | Clean App-Router layout, shared auth/rate-limit guards, thin API routes. No global state cruft. |
| Security             | 8     | Strong instincts throughout (SSRF allowlist, MIME-verified uploads, RLS, parameterized queries). Gaps: no CSP, server-side `getSession` for authz. |
| Performance          | 7     | Good use of RSC + `Promise.all`; risks around per-instance rate limiter and image proxy buffering. |
| Scalability          | 6     | Stateless app tier is fine; in-memory rate limiter and single Supabase pool are the ceiling for the stated targets. |
| Maintainability      | 8     | Consistent naming, small modules, excellent explanatory comments. |
| Accessibility        | 6     | Semantic HTML and `lang` set; needs an a11y sweep (labels, focus states, contrast) — not yet measured. |
| Code quality         | 8     | DRY guards, no `eval`/`dangerouslySetInnerHTML`, tight input validation. |
| **Technical debt**   | Low   | Mostly missing infra (tests, CSP, distributed rate limiting), not bad code. |
| **Production readiness** | 7 | Ship-ready for a launch/beta; needs tests + distributed rate limiting + CSP before "mission-critical". |

**Capacity estimate (unverified — no load test was run):** the stateless
Next.js tier on serverless will absorb the stated **5k concurrent / millions of
req/mo** comfortably. The real ceiling is **Supabase**: connection limits and
the read-heavy public pages. With sensible caching (below) and Postgres
connection pooling (PgBouncer/Supavisor), 5k concurrent is realistic. Without
pooling, expect connection exhaustion well before that. Estimated sustained
throughput is **caching-bound**, not compute-bound.

---

## What was changed in this pass

Small, reversible, build-verified changes only:

1. **Security headers** (`next.config.ts`) — added HSTS, `X-Content-Type-Options`,
   `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and
   `poweredByHeader: false`. Previously the config was empty and **no** security
   headers were sent. CSP intentionally deferred (see H-2).
2. **Server-side auth hardening** (`lib/api-auth.ts`) — `requireUser` now
   verifies the caller with `supabase.auth.getUser()` (re-validates the JWT
   against the Auth server) instead of `getSession()` (decodes the cookie only).
   The `session.user.id` shape is preserved, so no route changed. See H-1.
3. **Dependency patches** — `npm audit fix` cleared the high-severity `ws`
   advisory; Next bumped `16.2.4 → 16.2.10` (patch, same minor) for its security
   fixes. Remaining 2 moderate advisories are a build-time `postcss` transitive
   **inside Next's own internals**, unfixable without downgrading Next to v9 —
   accepted and tracked.

Build passes (`npm run build`, 40/40 routes generated) after every change.

---

## Findings

Severity: **Critical** (exploitable / data-loss) · **High** (real risk, fix
soon) · **Medium** (hardening / correctness) · **Low** (polish).

### Critical
None found. No SQLi (Supabase parameterizes; the one raw `.or()` filter strips
`,().` — see `lib/slugify.ts`), no `eval`/`dangerouslySetInnerHTML`, no hardcoded
secrets in tracked files, no RCE/deserialization surface, SSRF is allowlisted.

### High

- **H-1 — Server-side authorization used `getSession()`.** _(Fixed this pass in
  the API layer.)_ `getSession()` trusts the cookie without revalidating the
  token; Supabase's own guidance is to use `getUser()` on the server.
  **Still open:** ~10 Server Components and route handlers call `getSession()`
  directly for personalization (e.g. `app/match/[id]/page.tsx`,
  `app/players/[slug]/page.tsx`, `app/feed/page.tsx`, `app/tickets/page.tsx`,
  `app/daily/page.tsx`, `app/members/[username]/page.tsx`,
  `app/lists/[id]/page.tsx`). These are display-only (the DB still enforces RLS),
  so severity is lower there, but they should migrate to `getUser()` for
  consistency. _Fix: replace `getSession()` with `getUser()` in those files._

- **H-2 — No Content-Security-Policy.** The baseline headers now ship, but there
  is still no CSP, so a single injection would have no second line of defense.
  React auto-escaping makes injection unlikely, but CSP is defense-in-depth.
  _Fix: add a CSP in report-only mode first, enumerate the real sources (self,
  Supabase project URL for `connect-src` incl. `wss:`, the image proxy, inline
  styles / the hero `<video>`), then enforce._

- **H-3 — Rate limiting is per-instance in-memory.** `lib/rate-limit.ts` is
  honest about this. On serverless the effective limit is `limit × warm
  instances`, and it resets on cold start — so brute-force / abuse protection
  degrades exactly under load. _Fix: back it with Upstash/Redis (or Supabase) for
  a shared counter. The interface already anticipates this._

### Medium

- **M-1 — Avatar MIME trust.** `app/api/upload-avatar/route.ts` derives the
  extension from `file.type`, which is client-supplied and spoofable. The file
  lands in a separate `avatars` bucket served as an image, so blast radius is
  small, but a magic-byte sniff (check the first bytes for JPEG/PNG/WebP
  signatures) would close it fully.

- **M-2 — Open-redirect surface in `app/auth/callback/route.ts`.** `next` is
  concatenated as `` `${origin}${next}` ``. Prepending `origin` neutralizes the
  classic attack, but `next` should still be validated to start with a single
  `/` (reject `//`, `/\`, absolute URLs) as defense-in-depth. The client login
  form's use of `next` should be checked the same way.

- **M-3 — No image optimization config / `next/image` remotePatterns.** Remote
  logos and stadium photos are proxied through `/api/img`, which **buffers the
  full image in memory** (`arrayBuffer()`) before responding — a memory-pressure
  and latency cost under load. Prefer streaming the upstream body through, and/or
  configure `next/image` `remotePatterns` for the allowlisted CDNs so Next can
  optimize + cache them natively.

- **M-4 — No structured logging / observability.** Errors go to `console.error`.
  For a production system add a logger with levels + request correlation and an
  error tracker (Sentry/OpenTelemetry). Current code correctly avoids leaking
  internals to clients (good), but has no server-side visibility.

- **M-5 — No test suite.** There are no unit/integration/e2e tests. The pure
  logic modules (`lib/daily.ts`, `lib/slugify.ts`, `lib/format.ts`,
  `lib/badges.ts`) and the input-validation branches in the API routes are
  high-value, low-effort targets. See [Testing](#testing).

### Low

- **L-1 — `.devserver.log` / `.devserver.err` are committed** and leak a local
  Windows path + PID. Add them to `.gitignore` and remove from the tree.
- **L-2 — `README.md`** is still the `create-next-app` boilerplate; doesn't
  describe the app, env vars, or the `scripts/` operational tooling.
- **L-3 — No CI checks visible** for typecheck/lint/build on PRs (only the
  existing workflow in `.github/`). Wire `next build` + `eslint` into CI.
- **L-4 — Accessibility not yet measured.** Run axe/Lighthouse; audit form
  labels, focus-visible states, and color contrast against the dark theme.

---

## Performance notes

- **Good:** Server Components fetch in parallel (`Promise.all` in
  `search-suggest`, `match/[id]`), `next: { revalidate }` on the image proxy,
  static generation where possible (`/leagues`, `/world-cup` show ISR).
- **Watch:** the image proxy buffering (M-3); the per-instance limiter thrash
  under scale (H-3); search-suggest fires the admin (service-role) client on an
  unauthenticated, per-keystroke endpoint — it's IP rate-limited and reads only
  public columns, but consider a dedicated read-only role and a short edge cache.
- **Recommend:** add `Cache-Control`/`s-maxage` + `stale-while-revalidate` on
  public read pages (leagues, matches, players) to offload Supabase; ensure the
  hot query columns are indexed (`matches.kickoff_at`, `players.appearances`,
  the `home_team_id/away_team_id` filters, `ilike` name searches — a trigram
  index for the `%q%` searches).

## Scalability notes

- App tier is **stateless** → horizontally scalable. ✅
- Two shared-state chokepoints for the 5k-concurrent target: the **in-memory
  rate limiter** (H-3) and **Postgres connections** — enable Supavisor/PgBouncer
  transaction pooling and keep serverless function concurrency bounded.
- `scripts/sync.js` is a long-running external-API job — fine as a scheduled
  worker/cron, but it must not run inside a request. Add retry/backoff on the
  API-Football 429 path (it currently throws) and a circuit breaker.

## Testing

Recommended, in priority order:

1. **Unit** — `lib/daily.ts` (streak/points math, UTC boundaries),
   `lib/slugify.ts` (accents, injection-char stripping), `lib/format.ts`,
   `lib/badges.ts`. Pure functions, highest ROI.
2. **Integration** — API routes: auth rejection (401), rate-limit (429),
   validation branches (400), ownership checks (`list-match`, `attend-match`).
3. **E2E (Playwright)** — login → log a match → rate → comment; daily game
   one-play-per-day; search dropdown.
4. **Security** — an `img` proxy test asserting non-allowlisted hosts are
   rejected; a `predict`/`daily-play` test asserting out-of-range scores 400.
5. **Load** — k6/Artillery against the public read pages to find the real
   Supabase ceiling before launch.

---

## Operational task: "sync matches until today"

This **could not be executed in the audit environment** — it requires
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `API_FOOTBALL_KEY`
(none are present in this sandbox), and it writes to the **production**
database, which an ephemeral audit container must not do.

Run it from an environment that has `.env.local` populated:

```bash
# Daily sync — upcoming fixtures + finished results for the current season
node scripts/sync.js --mode=fixtures

# (optional) then refresh standings and recent-match stats
node scripts/sync.js --mode=standings
node scripts/sync.js --mode=stats --days=7
```

Recommendation: schedule `--mode=fixtures` on a cron (e.g. hourly) and
`--mode=live` on a tight interval only during match windows, as the script's
header already describes.

---

## Future recommendations (prioritized)

1. Migrate remaining `getSession()` → `getUser()` in Server Components (H-1).
2. Ship a CSP (report-only → enforce) (H-2).
3. Distributed rate limiting via Upstash/Redis (H-3).
4. Add a test suite + wire `build`/`lint`/`test` into CI (M-5, L-3).
5. Structured logging + error tracking (M-4).
6. Stream the image proxy / adopt `next/image` remotePatterns (M-3).
7. Postgres connection pooling + cache headers on public reads.
8. Accessibility pass (L-4).
