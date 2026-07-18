import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

const TARGET_TYPES = ['user', 'post', 'comment'] as const
const REASONS = ['spam', 'harassment', 'inappropriate', 'other'] as const
const MAX_DETAIL_LENGTH = 500

// Report a user, post, or comment for moderation review. Deliberately tight
// rate limit (5 per 5 minutes, vs. 30-60/min for toggle actions) — mass
// reporting is a realistic abuse vector on its own, distinct from what
// content the reports actually contain. rows are select-locked to
// service_role only (see the moderation migration); this route never reads
// them back.
export async function POST(request: Request) {
  const auth = await requireUser('report', 5, 300_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { target_type, target_id, reason, detail } = await request.json()

  if (!TARGET_TYPES.includes(target_type)) {
    return NextResponse.json({ error: 'Invalid target type' }, { status: 400 })
  }
  if (typeof target_id !== 'string' || !target_id) {
    return NextResponse.json({ error: 'target_id required' }, { status: 400 })
  }
  if (!REASONS.includes(reason)) {
    return NextResponse.json({ error: 'Invalid reason' }, { status: 400 })
  }
  if (detail !== undefined && detail !== null) {
    if (typeof detail !== 'string' || detail.length > MAX_DETAIL_LENGTH) {
      return NextResponse.json({ error: `Detail must be at most ${MAX_DETAIL_LENGTH} characters` }, { status: 400 })
    }
  }

  // Confirm the target exists and isn't the reporter's own content — returns
  // a clean 400 instead of a hard-to-debug orphaned report row.
  if (target_type === 'user') {
    if (target_id === session.user.id) {
      return NextResponse.json({ error: 'You cannot report yourself' }, { status: 400 })
    }
    const { data: target } = await supabase.from('users').select('id').eq('id', target_id).maybeSingle()
    if (!target) return NextResponse.json({ error: 'User not found' }, { status: 400 })
  } else if (target_type === 'post') {
    const { data: target } = await supabase.from('posts').select('user_id').eq('id', target_id).maybeSingle()
    if (!target) return NextResponse.json({ error: 'Post not found' }, { status: 400 })
    if (target.user_id === session.user.id) {
      return NextResponse.json({ error: 'You cannot report your own post' }, { status: 400 })
    }
  } else {
    const { data: target } = await supabase.from('comments').select('user_id').eq('id', target_id).maybeSingle()
    if (!target) return NextResponse.json({ error: 'Comment not found' }, { status: 400 })
    if (target.user_id === session.user.id) {
      return NextResponse.json({ error: 'You cannot report your own comment' }, { status: 400 })
    }
  }

  const { error } = await supabase.from('reports').insert({
    reporter_id: session.user.id,
    target_type,
    target_id,
    reason,
    detail: detail?.trim() || null,
  })

  if (error) {
    console.error('report insert failed:', error.message)
    return NextResponse.json({ error: 'Could not submit the report. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ reported: true })
}
