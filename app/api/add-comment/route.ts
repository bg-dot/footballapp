import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'

const MAX_BODY_LENGTH = 2000

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!rateLimit(`comment:${session.user.id}`, 5, 60_000)) {
    return tooManyRequests('You are commenting too fast. Try again in a minute.')
  }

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

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ comment: data })
}
