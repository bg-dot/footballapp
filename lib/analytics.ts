'use client'

import { track as vercelTrack } from '@vercel/analytics'

// Product events we care about. One narrow union instead of free-form strings
// so dashboards don't fill with typo'd variants.
export type AnalyticsEvent =
  | 'signup_completed'
  | 'first_log'
  | 'log_match'
  | 'rate_match'
  | 'comment_added'
  | 'daily_played'
  | 'prediction_made'
  | 'share_clicked'
  | 'follow_user'
  | 'post_created'
  | 'post_replied'

/**
 * Thin wrapper over the analytics provider so a future swap (e.g. PostHog for
 * higher free-tier event volume) is a one-file change. Never throws — analytics
 * must not break product flows.
 */
export function track(
  event: AnalyticsEvent,
  props?: Record<string, string | number | boolean>
) {
  try {
    vercelTrack(event, props)
  } catch {
    // analytics is best-effort
  }
}
