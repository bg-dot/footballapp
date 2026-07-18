export const ANALYTICS_EVENTS = [
  'signup_completed',
  'first_log',
  'log_match',
  'rate_match',
  'comment_added',
  'daily_played',
  'prediction_made',
  'share_clicked',
  'follow_user',
  'post_created',
  'post_replied',
  'landing_viewed',
  'signup_started',
  'favorite_team_selected',
  'first_follow_completed',
  'feed_viewed',
  'activation_completed',
  'notification_opened',
  'reply_received',
  'composer_opened',
  'match_tagged',
  'post_detail_opened',
  'daily_game_viewed',
] as const

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number]

const EVENT_SET: ReadonlySet<string> = new Set(ANALYTICS_EVENTS)

export function isAnalyticsEvent(value: unknown): value is AnalyticsEvent {
  return typeof value === 'string' && EVENT_SET.has(value)
}
