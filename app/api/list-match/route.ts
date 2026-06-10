import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'

// Add a match to a list
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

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

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

// Remove a match from a list
export async function DELETE(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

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
