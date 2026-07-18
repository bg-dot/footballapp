import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

export async function POST(req: NextRequest) {
  const auth = await requireUser('block', 30, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { userId } = await req.json()
  if (!userId || userId === session.user.id) {
    return NextResponse.json({ error: 'Invalid user' }, { status: 400 })
  }

  const blockerId = session.user.id

  const { data: existing } = await supabase
    .from('blocked_users')
    .select('id')
    .eq('blocker_id', blockerId)
    .eq('blocked_id', userId)
    .maybeSingle()

  if (existing) {
    await supabase.from('blocked_users').delete()
      .eq('blocker_id', blockerId).eq('blocked_id', userId)
    return NextResponse.json({ blocked: false })
  } else {
    // The blocked_users insert trigger also severs any existing follow
    // relationship in both directions (see the moderation migration).
    const { error } = await supabase.from('blocked_users').insert({ blocker_id: blockerId, blocked_id: userId })
    if (error) {
      console.error('block insert failed:', error.message)
      return NextResponse.json({ error: 'Could not block this user. Please try again.' }, { status: 500 })
    }
    return NextResponse.json({ blocked: true })
  }
}
