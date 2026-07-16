import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

// Toggles a like on a post; posts.likes_count is kept in sync by a trigger
export async function POST(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { post_id } = await request.json()
  if (!post_id) {
    return NextResponse.json({ error: 'post_id required' }, { status: 400 })
  }

  const { data: existing } = await supabase
    .from('post_likes')
    .select('id')
    .eq('user_id', session.user.id)
    .eq('post_id', post_id)
    .maybeSingle()

  if (existing) {
    await supabase.from('post_likes').delete().eq('id', existing.id)
    return NextResponse.json({ liked: false })
  } else {
    const { error } = await supabase
      .from('post_likes')
      .insert({ user_id: session.user.id, post_id })
    if (error) {
      console.error('post like failed:', error.message)
      return NextResponse.json({ error: 'Could not like the post. Please try again.' }, { status: 500 })
    }
    return NextResponse.json({ liked: true })
  }
}
