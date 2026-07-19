import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

const MAX_BODY_LENGTH = 280
const CONTEXT_ANCHORS_ENABLED =
  process.env.NEXT_PUBLIC_CONTEXT_ANCHORS_ENABLED === 'true'

type AnchorInput = {
  kind: 'match_stat' | 'lineup_player'
  source_key?: string | null
  player_id?: string | null
}

function isAnchorInput(value: unknown): value is AnchorInput {
  if (!value || typeof value !== 'object') return false
  const anchor = value as Record<string, unknown>
  if (anchor.kind === 'match_stat') {
    return typeof anchor.source_key === 'string'
      && anchor.source_key.length > 0
      && anchor.source_key.length <= 80
      && (anchor.player_id === undefined || anchor.player_id === null)
  }
  if (anchor.kind === 'lineup_player') {
    return typeof anchor.player_id === 'string'
      && anchor.player_id.length > 0
      && (anchor.source_key === undefined || anchor.source_key === null)
  }
  return false
}

export async function GET(request: Request) {
  const auth = await requireUser('post-anchor-options', 30, 60_000)
  if ('error' in auth) return auth.error
  if (!CONTEXT_ANCHORS_ENABLED) {
    return NextResponse.json({ enabled: false, options: [] })
  }

  const matchId = new URL(request.url).searchParams.get('match_id')
  if (!matchId) {
    return NextResponse.json({ error: 'match_id required' }, { status: 400 })
  }

  const { data, error } = await auth.supabase.rpc('get_match_anchor_options', {
    p_match_id: matchId,
  })
  if (error) {
    const status = error.code === '22023' ? 400 : 500
    if (status === 500) console.error('anchor options failed:', error.message)
    return NextResponse.json(
      { error: status === 400 ? 'Invalid match' : 'Could not load match context.' },
      { status }
    )
  }

  return NextResponse.json({ enabled: true, options: data ?? [] })
}

// Create a take (X-style short post). Exact football anchors are written
// atomically with the post by a database RPC; the legacy flow remains intact
// when the feature flag is disabled or no exact anchor is selected.
export async function POST(request: Request) {
  const auth = await requireUser('post', 5, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const payload = await request.json().catch(() => null)
  if (!payload || typeof payload !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const {
    body,
    match_id,
    parent_id,
    match_reference,
    anchor,
  } = payload as {
    body?: unknown
    match_id?: unknown
    parent_id?: unknown
    match_reference?: unknown
    anchor?: unknown
  }

  if (typeof body !== 'string' || !body.trim()) {
    return NextResponse.json({ error: 'body required' }, { status: 400 })
  }
  if (body.trim().length > MAX_BODY_LENGTH) {
    return NextResponse.json(
      { error: `Post must be at most ${MAX_BODY_LENGTH} characters` },
      { status: 400 }
    )
  }

  if (match_id !== undefined && match_id !== null && typeof match_id !== 'string') {
    return NextResponse.json({ error: 'Invalid match' }, { status: 400 })
  }
  if (parent_id !== undefined && parent_id !== null && typeof parent_id !== 'string') {
    return NextResponse.json({ error: 'Invalid parent post' }, { status: 400 })
  }
  if (
    match_reference !== undefined
    && match_reference !== null
    && !['stats', 'lineups'].includes(String(match_reference))
  ) {
    return NextResponse.json({ error: 'Invalid match reference' }, { status: 400 })
  }
  if (match_reference && (!match_id || parent_id)) {
    return NextResponse.json(
      { error: 'A match reference requires a tagged top-level post' },
      { status: 400 }
    )
  }

  if (anchor !== undefined && anchor !== null) {
    if (!CONTEXT_ANCHORS_ENABLED) {
      return NextResponse.json({ error: 'Exact match context is not enabled' }, { status: 400 })
    }
    if (!isAnchorInput(anchor) || !match_id || parent_id) {
      return NextResponse.json({ error: 'Invalid exact match context' }, { status: 400 })
    }

    const { data, error } = await supabase.rpc('create_post_with_anchor', {
      p_body: body.trim(),
      p_match_id: match_id,
      p_parent_id: null,
      p_match_reference: match_reference ?? null,
      p_anchor_kind: anchor.kind,
      p_anchor_source_key: anchor.source_key ?? null,
      p_anchor_player_id: anchor.player_id ?? null,
    })

    if (error) {
      const clientError = ['22023', '23503', '23514', '42501'].includes(error.code ?? '')
      if (!clientError) console.error('context post insert failed:', error.message)
      return NextResponse.json(
        {
          error: clientError
            ? 'The selected match context is no longer valid.'
            : 'Could not create the post. Please try again.',
        },
        { status: clientError ? 400 : 500 }
      )
    }
    return NextResponse.json(data)
  }

  // Replies must point at a top-level post.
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
    return NextResponse.json(
      { error: 'Could not create the post. Please try again.' },
      { status: 500 }
    )
  }
  return NextResponse.json({ post: data, anchor: null })
}

// Delete your own take (RLS also enforces ownership; the eq() makes intent
// explicit and returns a clean 404 when it is not yours).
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
    return NextResponse.json(
      { error: 'Could not delete the post. Please try again.' },
      { status: 500 }
    )
  }
  if (!data) return NextResponse.json({ error: 'Post not found' }, { status: 404 })
  return NextResponse.json({ deleted: true })
}
