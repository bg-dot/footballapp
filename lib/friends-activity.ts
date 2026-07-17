import type { SupabaseClient } from '@supabase/supabase-js'

export type FriendActivity = {
  username: string
  avatar_url: string | null
  rating: number | null
  logged: boolean
}

// "What the people you follow did with this match" — Letterboxd's signature
// social-proof block, extracted so other surfaces (homepage bands, profiles)
// can reuse the same merge rules instead of re-deriving them.
//
// Bounds, deliberately:
//  * follows capped at 150 — supabase-js sends .in() lists in the GET query
//    string, and ~150 UUIDs ≈ 5.5KB keeps well under proxy URL limits
//    (an unbounded list 414s and the block would silently vanish for the
//    most-connected users). Past 150 follows the block reads as a floor.
//  * per-source rows capped at 24 with deterministic recency ordering, so
//    the merged set is stable across renders. The "N people" count is a
//    floor once activity exceeds the caps — acceptable for a social-proof
//    strip; a SQL RPC join is the upgrade path if exact totals ever matter.
export async function getFriendsActivity(
  supabase: SupabaseClient,
  matchId: string,
  userId: string,
): Promise<FriendActivity[]> {
  const { data: follows, error: followsError } = await supabase
    .from('user_follows')
    .select('following_id')
    .eq('follower_id', userId)
    .limit(150)
  if (followsError) {
    console.error('[friends-activity] follows query failed:', followsError.message)
    return []
  }
  const followedIds = (follows ?? []).map(r => r.following_id)
  if (followedIds.length === 0) return []

  const [friendLogs, friendRatings] = await Promise.all([
    supabase
      .from('user_match_logs')
      .select('user_id, watched_at, user:users(username, avatar_url)')
      .eq('match_id', matchId)
      .in('user_id', followedIds)
      .order('watched_at', { ascending: false })
      .limit(24),
    supabase
      .from('user_match_ratings')
      .select('user_id, rating, created_at, user:users(username, avatar_url)')
      .eq('match_id', matchId)
      .in('user_id', followedIds)
      .order('created_at', { ascending: false })
      .limit(24),
  ])
  if (friendLogs.error) console.error('[friends-activity] logs query failed:', friendLogs.error.message)
  if (friendRatings.error) console.error('[friends-activity] ratings query failed:', friendRatings.error.message)

  const byUser = new Map<string, FriendActivity>()
  for (const r of (friendLogs.data ?? []) as any[]) {
    if (!r.user) continue
    byUser.set(r.user_id, { username: r.user.username, avatar_url: r.user.avatar_url, rating: null, logged: true })
  }
  for (const r of (friendRatings.data ?? []) as any[]) {
    if (!r.user) continue
    const existing = byUser.get(r.user_id)
    if (existing) existing.rating = r.rating
    else byUser.set(r.user_id, { username: r.user.username, avatar_url: r.user.avatar_url, rating: r.rating, logged: false })
  }
  return [...byUser.values()]
}
