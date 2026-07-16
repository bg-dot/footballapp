import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

const MAX_BODY_LENGTH = 2000

export async function POST(request: Request) {
  const auth = await requireUser('comment', 5, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { match_id, body, parent_id } = await request.json()

  if (!match_id || typeof body !== 'string' || !body.trim()) {
    return NextResponse.json({ error: 'match_id and body required' }, { status: 400 })
  }
  if (body.trim().length > MAX_BODY_LENGTH) {
    return NextResponse.json(
      { error: `Comment must be at most ${MAX_BODY_LENGTH} characters` },
      { status: 400 }
    )
  }

  // Replies must point at a top-level comment on the same match
  if (parent_id) {
    const { data: parent } = await supabase
      .from('comments')
      .select('match_id, parent_id')
      .eq('id', parent_id)
      .maybeSingle()
    if (!parent || parent.match_id !== match_id || parent.parent_id !== null) {
      return NextResponse.json({ error: 'Invalid parent comment' }, { status: 400 })
    }
  }

  // likes_count is omitted on purpose: the DB default (0) applies and the
  // column is write-protected for client roles
  const { data, error } = await supabase
    .from('comments')
    .insert({
      match_id,
      user_id: session.user.id,
      body: body.trim(),
      parent_id: parent_id ?? null,
    })
    .select('id, body, created_at, likes_count, parent_id')
    .single()

  if (error) {
    console.error('comment insert failed:', error.message)
    return NextResponse.json({ error: 'Could not post the comment. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ comment: data })
}
