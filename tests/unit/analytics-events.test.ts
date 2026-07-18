import assert from 'node:assert/strict'
import test from 'node:test'

import {
  ANALYTICS_EVENTS,
  isAnalyticsEvent,
} from '../../lib/analytics-events.ts'

test('analytics contract contains unique event names', () => {
  assert.equal(new Set(ANALYTICS_EVENTS).size, ANALYTICS_EVENTS.length)
})

test('analytics contract accepts known events and rejects arbitrary values', () => {
  assert.equal(isAnalyticsEvent('signup_completed'), true)
  assert.equal(isAnalyticsEvent('signup-completed'), false)
  assert.equal(isAnalyticsEvent(null), false)
})
