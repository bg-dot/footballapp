## Problem and outcome

- User/persona:
- Core loop strengthened:
- Problem:
- Measurable outcome:
- Non-goals:

## Contract

- API/data/algorithm invariants:
- Loading, empty, error and retry states:
- TR/EN copy:
- Accessibility and mobile behavior:

## Risk review

- [ ] Authorization/RLS tested for owner, unrelated user and anonymous
- [ ] Abuse, block/mute/report implications considered
- [ ] Retention, storage and query cost are bounded
- [ ] No secrets, personal content or ciphertext enters logs/analytics
- [ ] Migration is immutable, ordered and rollback/repair is described
- [ ] Performance budget and pagination/caching behavior are explicit

## Verification

- [ ] Lint
- [ ] Typecheck
- [ ] Unit/integration tests
- [ ] Migration and i18n guards
- [ ] Mobile typecheck (if affected)
- [ ] Production build
- [ ] Accessibility/keyboard check
- [ ] Live migration invariants (if applicable)
- [ ] Deployment and core-route smoke test

## Analytics and rollout

- Event intent/outcome authority:
- Test-account exclusion:
- Rollout:
- Rollback:
- Follow-up issue:
