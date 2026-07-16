import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

// Toggles a like on a comment; comments.likes_count is kept in sync by a trigger
export async function POST(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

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
    if (error) {
      console.error('comment like failed:', error.message)
      return NextResponse.json({ error: 'Could not like the comment. Please try again.' }, { status: 500 })
    }
    return NextResponse.json({ liked: true })
  }
}
