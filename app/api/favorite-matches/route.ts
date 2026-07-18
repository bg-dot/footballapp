import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'

const MAX_FAVORITES = 4

// Replaces the caller's full favorite-matches set on every save (the client
// always sends the complete ordered list) — simpler than diffing individual
// slots, and RLS's owner-only policy means this can only ever touch the
// caller's own rows regardless of what match_ids they send.
export async function PUT(request: Request) {
  const auth = await requireUser('favorite-matches', 20, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, user } = auth

  const body = await request.json().catch(() => null)
  const matchIds = body?.match_ids

  if (!Array.isArray(matchIds) || matchIds.some((id: unknown) => typeof id !== 'string')) {
    return NextResponse.json({ error: 'match_ids must be an array of strings' }, { status: 400 })
  }
  const deduped = Array.from(new Set(matchIds)).slice(0, MAX_FAVORITES)

  // The database function performs replace-all in one transaction. A failed
  // insert therefore cannot erase the previous favorites.
  const { error } = await supabase.rpc('replace_my_favorite_matches', {
    p_match_ids: deduped,
  })
  if (error) {
    console.error('[favorite-matches] replace failed:', error.message)
    return NextResponse.json({ error: 'One or more matches could not be saved' }, { status: 400 })
  }

  return NextResponse.json({ match_ids: deduped })
}
