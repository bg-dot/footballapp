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
  // Activation-funnel events (landing -> signup -> activated) — see
  // docs/product-review-roadmap.md P0 0.4. Queried from analytics_events,
  // not from Vercel's dashboard.
  | 'landing_viewed'
  | 'signup_started'
  | 'favorite_team_selected'
  | 'first_follow_completed'
  | 'feed_viewed'
  | 'activation_completed'
  | 'notification_opened'
  | 'reply_received'
  | 'composer_opened'
  | 'match_tagged'
  | 'post_detail_opened'
  | 'daily_game_viewed'

/**
 * Thin wrapper over the analytics provider so a future swap (e.g. PostHog for
 * higher free-tier event volume) is a one-file change. Never throws — analytics
 * must not break product flows.
 *
 * Fires twice on purpose: Vercel Analytics for the at-a-glance dashboard, and
 * /api/track for a queryable store (see the analytics_events migration) so an
 * actual activation funnel can be computed instead of eyeballed.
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
