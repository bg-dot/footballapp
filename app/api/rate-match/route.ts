import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

export async function POST(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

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

  if (error) {
    console.error('rate-match failed:', error.message)
    return NextResponse.json({ error: 'Could not update your rating. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { match_id } = await request.json()

  const { error } = await supabase
    .from('user_match_ratings')
    .delete()
    .eq('user_id', session.user.id)
    .eq('match_id', match_id)

  if (error) {
    console.error('rate-match failed:', error.message)
    return NextResponse.json({ error: 'Could not update your rating. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
