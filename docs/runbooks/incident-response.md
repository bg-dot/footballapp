# Incident Response Runbook

## Severity

- **SEV-1:** cross-user data exposure, account compromise, destructive corruption, or core site unavailable.
- **SEV-2:** major journey broken, sustained high error/latency, message expiry or safety controls failing.
- **SEV-3:** localized/degraded feature with a workaround.

## Response

1. Confirm impact from logs, route probes and database facts; do not infer from a single dashboard.
2. Assign incident lead, timestamp the start and preserve evidence without copying personal content.
3. Stabilize with the smallest reversible action: disable a feature path, roll back deployment, revoke permission, or pause a job.
4. For suspected exposure, stop the leaking read path first, then determine affected rows and actors.
5. Verify auth/RLS using owner, unrelated authenticated user, anonymous and service-role cases.
6. Verify core routes, mutations, cron health and error rates after mitigation.
7. Communicate known facts, uncertainty, user impact and next update time.
8. Within 72 hours, write a blameless review with root cause, detection gap, corrective owner and due date.

## Triggers

Escalate on any authorization bypass, repeated 5xx above 2% for five minutes, core p95 above two seconds for 15 minutes, failed deletion/expiry jobs, build/deploy failure blocking a security fix, or unexpected storage/query growth.

Free-tier limits are operational constraints, not permission to skip verification. Do not create paid resources during response without explicit owner approval. Prefer rollback and bounded degradation.
