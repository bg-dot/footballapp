import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

// Toggles the watch log: inserts if not present, deletes if already logged
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!rateLimit(`toggle:${session.user.id}`, 60, 60_000)) {
    return tooManyRequests()
  }

  const { match_id } = await request.json()

  if (!match_id) {
    return NextResponse.json({ error: 'match_id required' }, { status: 400 })
  }

  // Check if already logged
  const { data: existing } = await supabase
    .from('user_match_logs')
    .select('id')
    .eq('user_id', session.user.id)
    .eq('match_id', match_id)
    .maybeSingle()

  if (existing) {
    await supabase
      .from('user_match_logs')
      .delete()
      .eq('id', existing.id)
    return NextResponse.json({ logged: false })
  } else {
    await supabase
      .from('user_match_logs')
      .insert({ user_id: session.user.id, match_id })
    return NextResponse.json({ logged: true })
  }
}
