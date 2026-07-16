import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

// Saves a score prediction. A DB trigger rejects picks once the match kicks off.
export async function POST(request: Request) {
  const auth = await requireUser('predict')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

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
    if (!locked) console.error('prediction upsert failed:', error.message)
    return NextResponse.json(
      { error: locked ? 'This match has already kicked off.' : 'Could not save your prediction. Please try again.' },
      { status: locked ? 409 : 500 }
    )
  }
  return NextResponse.json({ ok: true })
}
