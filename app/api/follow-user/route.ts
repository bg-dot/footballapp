import { createSupabaseServerClient } from '@/lib/supabase-server'
import { NextRequest, NextResponse } from 'next/server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  if (!rateLimit(`follow:${session.user.id}`, 30, 60_000)) {
    return tooManyRequests()
  }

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
