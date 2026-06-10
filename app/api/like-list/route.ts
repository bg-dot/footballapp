import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

// Toggles a like on a list
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!rateLimit(`toggle:${session.user.id}`, 60, 60_000)) {
    return tooManyRequests()
  }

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
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ liked: true })
  }
}
