'use client'

import type { AnalyticsEvent } from '@/lib/analytics-events'
export type { AnalyticsEvent } from '@/lib/analytics-events'

/**
 * Thin wrapper over the analytics provider so a future swap (e.g. PostHog for
 * higher free-tier event volume) is a one-file change. Never throws — analytics
 * must not break product flows.
 *
 * Events stay in the project's own Supabase analytics sink. Keeping behavioral
 * metadata first-party avoids exporting user activity to an additional vendor.
 */
export function track(
  event: AnalyticsEvent,
  props?: Record<string, string | number | boolean>
) {
  try {
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, properties: props ?? {} }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // analytics is best-effort
  }
}
