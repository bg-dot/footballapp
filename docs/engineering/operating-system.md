# 90X Product & Engineering Operating System

Status: active source of truth  
Owner: product and engineering  
Review cadence: weekly during launch, monthly afterward

## Product promise

90X is a personal football memory archive with a social layer. A member can record what they watched, rate and discuss matches, create collections, discover people with similar football taste, and return to meaningful conversations. The product is not a generic score app and must not optimize for empty scrolling.

## Principles

1. **Archive before algorithm.** A user's records remain useful even if the social graph is empty.
2. **Conversation over outrage.** Ranking rewards relevance and variety, never rage bait.
3. **Trust is a feature.** Privacy, block/mute, reporting, data retention, and test-account exclusion are product contracts.
4. **Fast first value.** Signup asks only what is necessary; deeper profile work is progressive.
5. **Evidence over vanity.** Pre-launch test traffic is excluded from product decisions.
6. **Free-tier discipline.** Every recurring job, query, upload, and message has a bounded cost envelope.
7. **Turkish-first, bilingual by contract.** New visible copy ships in both TR and EN.

## Primary personas and jobs

| Persona | Core job | First value | Return reason |
|---|---|---|---|
| Match archivist | Remember watched matches and opinions | First log/rating | Personal archive grows |
| Social analyst | Discuss tactics, lineups and statistics | First referenced post | Replies and trusted peers |
| Explorer | Find matches, reviews and lists | Useful Discover session | Fresh, diverse material |
| Community curator | Publish thematic collections | First public list | Saves, likes and discussion |

## Core loops

- **Archive loop:** match detail → log/rate/reference → profile archive → revisit.
- **Conversation loop:** post/review → relevant discovery → reply → notification → thread.
- **Discovery loop:** following/discover → profile/list/match → follow or save → better next session.
- **Daily loop:** daily game or fixture prompt → lightweight action → share/reply → return.

Each shipped feature must strengthen at least one loop and state which one in its PR.

## Lifecycle and activation

Activation is evidence-based, not a checkbox. A member is activated after selecting a favourite team, recording meaningful football activity, following relevant people, and publishing or replying. The activation checklist is dismissible and derived from canonical data. Test users never enter launch funnels.

Key stages: landing → signup started → signup completed → favourite team → first follow → first log/post → activation → day-1 return → day-7 return.

## Algorithm contracts

### Following

Reverse chronological content from followed people and the viewer. No popularity penalty, hidden sponsorship, or test-user activity. Stable pagination must eventually use a composite cursor `(created_at, id)`.

### Discover v1

Take a bounded recent candidate window, remove blocked/muted/test content, apply deterministic relevance and source diversity, then interleave match-linked and general posts. Constraints:

- no author dominates a page;
- general football posts and match reviews are both represented when available;
- ties are deterministic;
- partial source failure is observable;
- inputs, version and output can be reproduced in a unit test.

Ranking changes require an ADR, offline fixtures, guardrail metrics, and a rollback path.

## Measurement

North-star proxy before sufficient users: percentage of invited users who create a meaningful archive action and return within seven days. Do not optimize small pre-launch counts.

| Area | Metric | Guardrail |
|---|---|---|
| Activation | signup → activated | signup completion time/errors |
| Archive | logs/ratings per activated user | delete/edit failure rate |
| Conversation | posts receiving a genuine reply | blocks/reports per 100 posts |
| Discovery | useful downstream actions/session | author/source concentration |
| Retention | D1 and D7 return cohorts | notification opt-out |
| Reliability | successful request and page load rate | p95 latency, DB load |

Client events represent intent; database facts represent completed outcomes. Raw events retain 30 days, daily aggregate counts persist, and test actors are excluded.

## Reliability and scale gates

Initial targets: 99.5% successful core requests, p95 server response below 1 second for cached/public reads and below 2 seconds for authenticated mutations, no unbounded query or upload, and zero known cross-user authorization leak.

Capacity gates:

- **0–100 WAU:** measure query counts, verify RLS, cap payloads and retention.
- **100–1k WAU:** composite cursors, feed query budgets, index review, load fixtures.
- **1k–10k WAU:** feed projection/RPC, background aggregation, cache strategy, connection/load tests.
- **10k+ WAU:** regional/database capacity review from measured bottlenecks—not speculative microservices.

A gate is crossed on sustained production evidence, not total registrations.

## Delivery workflow

1. Write problem, persona, loop and measurable outcome.
2. Define API/data/algorithm contracts, abuse cases and rollback.
3. Implement on a branch with migrations as immutable files.
4. Run lint, typecheck, unit tests, migration guard, i18n guard, mobile typecheck and production build.
5. Review RLS, retention, accessibility, loading/empty/error states and performance.
6. Apply migrations in order, verify live invariants, merge only green code.
7. Observe deployment and core routes; record exceptions and follow-up work.

### Definition of ready

A story names the user problem, non-goals, acceptance criteria, data owner, privacy/abuse implications, analytics authority, performance budget and rollback.

### Definition of done

Code and schema are reviewed; all states and locales work; authorization is tested at the database boundary; events distinguish intent/outcome; costs are bounded; CI is green; migration and production verification evidence exists; documentation is updated.

## Operating cadence and ownership

- Daily during launch: errors, latency, abuse queue, failed jobs.
- Weekly: activation cohort, retention, top failed journeys, query/storage growth, editorial quality.
- Monthly: threat model, RLS/advisors, capacity gate, dependency/security audit and roadmap pruning.
- Every incident: stabilize, communicate, verify, then publish a blameless corrective action.

Repository code, canonical migrations, ADRs, runbooks and event catalog are the source of truth. Dashboard-only configuration must be recorded in a runbook or issue.
