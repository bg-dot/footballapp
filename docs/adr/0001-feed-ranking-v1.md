# ADR 0001: Feed ranking v1

- Status: Accepted
- Date: 2026-07-19
- Decision owners: Product and Engineering

## Context

90X has two different promises: Following should be predictable, while Discover should mix match-linked reviews and general football posts without letting one active account dominate. Pre-launch activity and test accounts must not teach the product a false popularity model.

## Decision

Following remains reverse chronological. Discover selects a bounded recent window, excludes test and safety-filtered content, scores candidates deterministically, applies author/source diversity, and interleaves match-linked and general posts when both exist.

The same ranking module is used by server delivery and unit fixtures. No paid recommendation service, opaque model, or engagement-only score is introduced.

## Invariants

- identical input and algorithm version produce identical output;
- blocked, muted and test actors are absent;
- an author cannot dominate a page when alternatives exist;
- match and general sources both appear when available;
- pagination does not duplicate content within a session;
- failures are observable and safe to retry.

## Consequences

This provides explainability and a clean experimental baseline but does not learn individual taste. The current timestamp-only cursor can skip or duplicate equal timestamps; it must become `(created_at, id)` before the 1k-WAU gate.

## Measurement and rollback

Track downstream archive/follow/reply actions, source mix, author concentration, latency and report/block rates. Rollback is a single configuration/code reversion to chronological Discover. Ranking revisions require a new ADR or explicit amendment with fixture changes.
