# 90X
# The codes are totally written by AI's especially Claude Code and Codex. I didnt want to edit any part because my main goal was to seeing skills of AI.
# You can check the website from the address: https://ninetyplusarchive.vercel.app/
90X is a personal football archive with a social layer. People can log and rate
matches, write match reviews or general football posts, build lists, play the
daily prediction game, follow other members, and exchange device-bound encrypted
messages that expire after 24 hours.

The product is designed to provide value before a social graph exists: a user's
archive, ratings and writing are useful even when the community is small.

## Stack

- Next.js 16 App Router and React 19
- TypeScript
- Supabase Auth, Postgres, Storage, Realtime and Cron
- Vercel
- Expo/React Native mobile client in `mobile/`

## Repository map

| Path | Responsibility |
| --- | --- |
| `app/[locale]` | English/Turkish web routes |
| `app/api` | Authenticated and public HTTP contracts |
| `components` | Web interaction and presentation components |
| `lib` | Product algorithms, data access, auth, crypto and shared contracts |
| `supabase/migrations` | Canonical additive database changes |
| `tests/unit` | Deterministic algorithm and validation tests |
| `mobile` | Expo mobile application |
| `docs/engineering` | Product and engineering operating system |
| `docs/adr` | Accepted architecture and algorithm decisions |
| `docs/runbooks` | Operational response procedures |

## Local verification

Use Node.js 22 or newer.

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run check:migrations
npm run check:i18n
npm run build
```

For the mobile client:

```bash
cd mobile
npm ci --legacy-peer-deps
npx tsc --noEmit
```

## Environment

Create a local `.env.local` without committing secrets:

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Optional integrations must degrade safely when absent. Do not add a paid
dependency without a measured scaling gate and an explicit decision.

Never expose `SUPABASE_SERVICE_ROLE_KEY` or any other secret through a
`NEXT_PUBLIC_` variable.

## Database changes

1. Add an ordered, idempotent file under `supabase/migrations/`.
2. Review RLS, grants, retention, indexes and rollback implications.
3. Run the migration manifest check and CI.
4. Apply the reviewed migration once to the linked Supabase project.
5. Verify the resulting schema, policies and query behavior.
6. Deploy application code only after additive database changes are compatible.

Destructive cleanup is a separate, later operation after the new application
version is stable.

## Delivery

All work lands through a scoped branch and pull request. A change is not done
because it builds; it must satisfy the interaction, security, i18n,
accessibility, analytics, performance, test and rollback checks in the PR
template.

Vercel previews are automatic for branches. Avoid repeated no-op commits: the
Hobby plan has an hourly build limit. Production is promoted only from reviewed
`main` code, then smoke-tested on the Turkish home, feed, matches and signup
routes.

## Engineering source of truth

- [Product and engineering operating system](docs/engineering/operating-system.md)
- [Feed ranking ADR](docs/adr/0001-feed-ranking-v1.md)
- [Analytics event catalog](docs/analytics/event-catalog.md)
- [Incident response runbook](docs/runbooks/incident-response.md)
- [Moderation runbook](docs/runbooks/moderation.md)
- [Scale readiness review](docs/scale-readiness-2026-07.md)

`AUDIT.md` and the product review roadmap are dated evidence. Executable tests,
database constraints and accepted ADRs take precedence when historical documents
become stale.
