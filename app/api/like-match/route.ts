import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { match_id } = await request.json()
  if (!match_id) return NextResponse.json({ error: 'match_id required' }, { status: 400 })

  const { data: existing } = await supabase
    .from('user_match_likes')
    .select('id')
    .eq('user_id', session.user.id)
    .eq('match_id', match_id)
    .maybeSingle()

  if (existing) {
    await supabase.from('user_match_likes').delete().eq('id', existing.id)
    return NextResponse.json({ liked: false })
  } else {
    await supabase.from('user_match_likes').insert({ user_id: session.user.id, match_id })
    return NextResponse.json({ liked: true })
  }
}
