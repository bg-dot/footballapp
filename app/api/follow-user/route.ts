import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Desired-state follow contract.
 *
 * PUT is intentionally idempotent: retrying { following: true } can never
 * unfollow someone. This matters when a mobile connection times out after the
 * database mutation but before the response reaches the client.
 */
export async function PUT(req: NextRequest) {
  const auth = await requireUser('follow', 30, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const { userId, following } = (body ?? {}) as {
    userId?: unknown
    following?: unknown
  }
  if (
    typeof userId !== 'string'
    || !UUID.test(userId)
    || typeof following !== 'boolean'
    || userId === session.user.id
  ) {
    return NextResponse.json({ error: 'Invalid follow state' }, { status: 400 })
  }

  const followerId = session.user.id
  const { data: existing, error: lookupError } = await supabase
    .from('user_follows')
    .select('id')
    .eq('follower_id', followerId)
    .eq('following_id', userId)
    .maybeSingle()

  if (lookupError) {
    console.error('[follow] lookup failed:', lookupError.message)
    return NextResponse.json({ error: 'Follow state could not be updated' }, { status: 500 })
  }

  if (following) {
    if (existing) return NextResponse.json({ following: true, changed: false })

    const { error } = await supabase
      .from('user_follows')
      .insert({ follower_id: followerId, following_id: userId })

    // A concurrent identical request may win the unique-key race. The desired
    // state still exists, so treat that retry as success.
    if (error?.code === '23505') {
      return NextResponse.json({ following: true, changed: false })
    }
    if (error) {
      console.error('[follow] insert failed:', error.message)
      const status = error.code === '42501' ? 403 : 500
      return NextResponse.json({ error: 'This account cannot be followed' }, { status })
    }
    return NextResponse.json({ following: true, changed: true })
  }

  if (!existing) return NextResponse.json({ following: false, changed: false })

  const { data: deleted, error } = await supabase
    .from('user_follows')
    .delete()
    .eq('follower_id', followerId)
    .eq('following_id', userId)
    .select('id')

  if (error) {
    console.error('[follow] delete failed:', error.message)
    return NextResponse.json({ error: 'Follow state could not be updated' }, { status: 500 })
  }
  return NextResponse.json({ following: false, changed: (deleted?.length ?? 0) > 0 })
}
