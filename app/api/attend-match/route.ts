import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

// Toggles "I watched this at the stadium". Attending implies the match is
// logged, so a missing log row is created with attended = true.
export async function POST(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { match_id } = await request.json()
  if (!match_id) {
    return NextResponse.json({ error: 'match_id required' }, { status: 400 })
  }

  const { data: existing } = await supabase
    .from('user_match_logs')
    .select('id, attended')
    .eq('user_id', session.user.id)
    .eq('match_id', match_id)
    .maybeSingle()

  if (existing) {
    const { error } = await supabase
      .from('user_match_logs')
      .update({ attended: !existing.attended })
      .eq('id', existing.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ attended: !existing.attended, logged: true })
  }

  const { error } = await supabase
    .from('user_match_logs')
    .insert({ user_id: session.user.id, match_id, attended: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ attended: true, logged: true })
}
