import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

export async function POST(req: NextRequest) {
  const auth = await requireUser('follow', 30, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { userId } = await req.json()
  if (!userId || userId === session.user.id) {
    return NextResponse.json({ error: 'Invalid user' }, { status: 400 })
  }

  const followerId = session.user.id

  // Check if already following
  const { data: existing } = await supabase
    .from('user_follows')
    .select('id')
    .eq('follower_id', followerId)
    .eq('following_id', userId)
    .maybeSingle()

  if (existing) {
    await supabase.from('user_follows').delete()
      .eq('follower_id', followerId).eq('following_id', userId)
    return NextResponse.json({ following: false })
  } else {
    await supabase.from('user_follows').insert({ follower_id: followerId, following_id: userId })
    return NextResponse.json({ following: true })
  }
}
