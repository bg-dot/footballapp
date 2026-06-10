import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

// Toggles a like on a comment; comments.likes_count is kept in sync by a trigger
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!rateLimit(`toggle:${session.user.id}`, 60, 60_000)) {
    return tooManyRequests()
  }

  const { comment_id } = await request.json()
  if (!comment_id) {
    return NextResponse.json({ error: 'comment_id required' }, { status: 400 })
  }

  const { data: existing } = await supabase
    .from('comment_likes')
    .select('id')
    .eq('user_id', session.user.id)
    .eq('comment_id', comment_id)
    .maybeSingle()

  if (existing) {
    await supabase.from('comment_likes').delete().eq('id', existing.id)
    return NextResponse.json({ liked: false })
  } else {
    const { error } = await supabase
      .from('comment_likes')
      .insert({ user_id: session.user.id, comment_id })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ liked: true })
  }
}
