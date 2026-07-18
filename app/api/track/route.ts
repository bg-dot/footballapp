import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'
import { isAnalyticsEvent } from '@/lib/analytics-events'

const MAX_EVENT_LENGTH = 64
const MAX_PROPERTIES_JSON_LENGTH = 2000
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
  if (typeof event !== 'string' || !event.trim() || event.length > MAX_EVENT_LENGTH || !isAnalyticsEvent(event)) {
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
