import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

// Toggles a like on a list
export async function POST(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { list_id } = await request.json()
  if (!list_id) {
    return NextResponse.json({ error: 'list_id required' }, { status: 400 })
  }

  const { data: existing } = await supabase
    .from('list_likes')
    .select('id')
    .eq('user_id', session.user.id)
    .eq('list_id', list_id)
    .maybeSingle()

  if (existing) {
    await supabase.from('list_likes').delete().eq('id', existing.id)
    return NextResponse.json({ liked: false })
  } else {
    const { error } = await supabase
      .from('list_likes')
      .insert({ user_id: session.user.id, list_id })
    if (error) {
      console.error('list like failed:', error.message)
      return NextResponse.json({ error: 'Could not like the list. Please try again.' }, { status: 500 })
    }
    return NextResponse.json({ liked: true })
  }
}
