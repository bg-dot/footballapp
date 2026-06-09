import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!rateLimit(`toggle:${session.user.id}`, 60, 60_000)) {
    return tooManyRequests()
  }

  const { match_id, rating } = await request.json()

  if (!match_id || typeof rating !== 'number' || rating < 1 || rating > 10) {
    return NextResponse.json({ error: 'Invalid input' }, { status: 400 })
  }

  const { error } = await supabase
    .from('user_match_ratings')
    .upsert(
      { user_id: session.user.id, match_id, rating },
      { onConflict: 'user_id,match_id' }
    )

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { match_id } = await request.json()

  const { error } = await supabase
    .from('user_match_ratings')
    .delete()
    .eq('user_id', session.user.id)
    .eq('match_id', match_id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
