import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

// Add a match to a list
export async function POST(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { list_id, match_id, note } = await request.json()

  if (!list_id || !match_id) {
    return NextResponse.json({ error: 'list_id and match_id required' }, { status: 400 })
  }
  if (note && (typeof note !== 'string' || note.length > 500)) {
    return NextResponse.json({ error: 'Note must be at most 500 characters' }, { status: 400 })
  }

  // Verify the list belongs to this user
  const { data: list } = await supabase
    .from('user_lists')
    .select('user_id')
    .eq('id', list_id)
    .single()

  if (!list || list.user_id !== session.user.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { error } = await supabase
    .from('user_list_matches')
    .upsert({ list_id, match_id, note: note || null }, { onConflict: 'list_id,match_id' })

  if (error) {
    console.error('list-match upsert failed:', error.message)
    return NextResponse.json({ error: 'Could not update the list. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

// Remove a match from a list
export async function DELETE(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { list_id, match_id } = await request.json()

  const { data: list } = await supabase
    .from('user_lists')
    .select('user_id')
    .eq('id', list_id)
    .single()

  if (!list || list.user_id !== session.user.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  await supabase
    .from('user_list_matches')
    .delete()
    .eq('list_id', list_id)
    .eq('match_id', match_id)

  return NextResponse.json({ ok: true })
}
