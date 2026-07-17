import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

const MAX_BODY_LENGTH = 280

// Create a take (X-style short post). Optional match tag, one level of
// replies — same thread rule the comments API enforces.
export async function POST(request: Request) {
  const auth = await requireUser('post', 5, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { body, match_id, parent_id, match_reference } = await request.json()

  if (typeof body !== 'string' || !body.trim()) {
    return NextResponse.json({ error: 'body required' }, { status: 400 })
  }
  if (body.trim().length > MAX_BODY_LENGTH) {
    return NextResponse.json(
      { error: `Post must be at most ${MAX_BODY_LENGTH} characters` },
      { status: 400 }
    )
  }

  if (match_reference !== undefined && match_reference !== null && !['stats', 'lineups'].includes(match_reference)) {
    return NextResponse.json({ error: 'Invalid match reference' }, { status: 400 })
  }
  if (match_reference && (!match_id || parent_id)) {
    return NextResponse.json({ error: 'A match reference requires a tagged top-level post' }, { status: 400 })
  }

  // Replies must point at a top-level post
  if (parent_id) {
    const { data: parent } = await supabase
      .from('posts')
      .select('parent_id')
      .eq('id', parent_id)
      .maybeSingle()
    if (!parent || parent.parent_id !== null) {
      return NextResponse.json({ error: 'Invalid parent post' }, { status: 400 })
    }
  }

  // A tagged match must exist (FK would catch it anyway; this returns a
  // clean 400 instead of a 500)
  if (match_id) {
    const { data: match } = await supabase
      .from('matches')
      .select('id')
      .eq('id', match_id)
      .maybeSingle()
    if (!match) {
      return NextResponse.json({ error: 'Invalid match' }, { status: 400 })
    }
  }

  // likes_count omitted: DB default 0, column write-protected for client roles
  const { data, error } = await supabase
    .from('posts')
    .insert({
      user_id: session.user.id,
      body: body.trim(),
      match_id: match_id ?? null,
      parent_id: parent_id ?? null,
      match_reference: match_reference ?? null,
    })
    .select('id, body, match_id, parent_id, match_reference, likes_count, created_at')
    .single()

  if (error) {
    console.error('post insert failed:', error.message)
    return NextResponse.json({ error: 'Could not create the post. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ post: data })
}

// Delete your own take (RLS also enforces ownership; the eq() makes intent
// explicit and returns a clean 404 when it's not yours)
export async function DELETE(request: Request) {
  const auth = await requireUser('toggle')
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { post_id } = await request.json()
  if (!post_id) {
    return NextResponse.json({ error: 'post_id required' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('posts')
    .delete()
    .eq('id', post_id)
    .eq('user_id', session.user.id)
    .select('id')
    .maybeSingle()

  if (error) {
    console.error('post delete failed:', error.message)
    return NextResponse.json({ error: 'Could not delete the post. Please try again.' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Post not found' }, { status: 404 })
  return NextResponse.json({ deleted: true })
}
