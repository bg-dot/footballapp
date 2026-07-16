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
    const attended = !existing.attended
    const { error } = await supabase
      .from('user_match_logs')
      // un-attending also clears the companion
      .update(attended ? { attended } : { attended, attended_with: null, attended_with_user_id: null })
      .eq('id', existing.id)
    if (error) {
      console.error('attend toggle failed:', error.message)
      return NextResponse.json({ error: 'Could not update attendance. Please try again.' }, { status: 500 })
    }
    return NextResponse.json({ attended, logged: true })
  }

  const { error } = await supabase
    .from('user_match_logs')
    .insert({ user_id: session.user.id, match_id, attended: true })
  if (error) {
    console.error('attend insert failed:', error.message)
    return NextResponse.json({ error: 'Could not update attendance. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ attended: true, logged: true })
}

// Sets who you watched the match with. Free text, or — when the name matches
// an existing username — a linked 90X user for a shared ticket.
export async function PATCH(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { match_id, with_name } = await request.json()
  if (!match_id) {
    return NextResponse.json({ error: 'match_id required' }, { status: 400 })
  }
  if (with_name !== null && (typeof with_name !== 'string' || with_name.length > 50)) {
    return NextResponse.json({ error: 'Name must be at most 50 characters' }, { status: 400 })
  }

  const name = with_name?.trim() || null
  let companionUserId: string | null = null
  let companionName = name

  if (name) {
    const { data: companion } = await supabase
      .from('users')
      .select('id, username')
      .ilike('username', name)
      .neq('id', session.user.id)
      .maybeSingle()
    if (companion) {
      companionUserId = companion.id
      companionName = companion.username
    }
  }

  const { error } = await supabase
    .from('user_match_logs')
    .update({ attended_with: companionName, attended_with_user_id: companionUserId })
    .eq('user_id', session.user.id)
    .eq('match_id', match_id)
    .eq('attended', true)

  if (error) {
    console.error('attend-with update failed:', error.message)
    return NextResponse.json(
      { error: "We couldn't save that right now. Please try again." },
      { status: 500 }
    )
  }
  return NextResponse.json({ with_name: companionName, is_user: !!companionUserId })
}
