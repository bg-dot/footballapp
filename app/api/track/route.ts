import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'

const MAX_EVENT_LENGTH = 64
const MAX_PROPERTIES_JSON_LENGTH = 2000
const ALLOWED_EVENTS = new Set([
  'signup_completed', 'first_log', 'log_match', 'rate_match',
  'comment_added', 'daily_played', 'prediction_made', 'share_clicked',
  'follow_user', 'post_created', 'post_replied', 'landing_viewed',
  'signup_started', 'favorite_team_selected', 'first_follow_completed',
  'feed_viewed', 'activation_completed', 'notification_opened',
  'reply_received', 'composer_opened', 'match_tagged',
  'post_detail_opened', 'daily_game_viewed',
])

// Best-effort analytics sink — persists lib/analytics.ts events to a
// queryable table (see the analytics_events migration) instead of only
// Vercel's dashboard. Anonymous (pre-login) events are allowed on purpose:
// landing_viewed/signup_started fire before a session exists. IP-based
// rate limit since there's no user to key on for those.
export async function POST(request: NextRequest) {
  if (!(await rateLimit(`track:${clientIp(request)}`, 120, 60_000))) {
    return tooManyRequests()
  }

  let body: { event?: unknown; properties?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  const { event, properties } = body
  if (typeof event !== 'string' || !event.trim() || event.length > MAX_EVENT_LENGTH || !ALLOWED_EVENTS.has(event)) {
    return NextResponse.json({ error: 'Invalid event' }, { status: 400 })
  }
  const safeProperties = properties && typeof properties === 'object' ? properties : {}
  if (JSON.stringify(safeProperties).length > MAX_PROPERTIES_JSON_LENGTH) {
    return NextResponse.json({ error: 'Properties too large' }, { status: 400 })
  }

  const authClient = await createSupabaseServerClient()
  const { data: { user } } = await authClient.auth.getUser()

  const { error } = await createSupabaseAdminClient().from('analytics_events').insert({
    user_id: user?.id ?? null,
    event,
    properties: safeProperties,
  })
  if (error) {
    console.error('track insert failed:', error.message)
    return NextResponse.json({ error: 'Could not record event' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
