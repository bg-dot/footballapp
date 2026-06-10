import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

// Saves a score prediction. A DB trigger rejects picks once the match kicks off.
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!rateLimit(`predict:${session.user.id}`, 60, 60_000)) {
    return tooManyRequests()
  }

  const { match_id, home_score, away_score } = await request.json()

  const valid = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 20
  if (!match_id || !valid(home_score) || !valid(away_score)) {
    return NextResponse.json({ error: 'Invalid prediction' }, { status: 400 })
  }

  const { error } = await supabase
    .from('user_predictions')
    .upsert(
      { user_id: session.user.id, match_id, home_score, away_score },
      { onConflict: 'user_id,match_id' }
    )

  if (error) {
    const locked = error.message.includes('locked')
    return NextResponse.json(
      { error: locked ? 'This match has already kicked off.' : error.message },
      { status: locked ? 409 : 500 }
    )
  }
  return NextResponse.json({ ok: true })
}
