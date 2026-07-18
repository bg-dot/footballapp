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
      .select('user_id, watched_at')
      .eq('match_id', matchId)
      .in('user_id', followedIds)
      .order('watched_at', { ascending: false })
      .limit(24),
    supabase
      .from('user_match_ratings')
      .select('user_id, rating, created_at')
      .eq('match_id', matchId)
      .in('user_id', followedIds)
      .order('created_at', { ascending: false })
      .limit(24),
  ])
  if (friendLogs.error) console.error('[friends-activity] logs query failed:', friendLogs.error.message)
  if (friendRatings.error) console.error('[friends-activity] ratings query failed:', friendRatings.error.message)

  const actorIds = [...new Set([
    ...(friendLogs.data ?? []).map(row => row.user_id),
    ...(friendRatings.data ?? []).map(row => row.user_id),
  ])]
  if (actorIds.length === 0) return []

  // These activity tables predate public.users foreign keys in production,
  // so PostgREST cannot embed users through a relationship. Resolve all
  // profiles in one bounded query instead of relying on a missing schema link.
  const { data: profiles, error: profilesError } = await supabase
    .from('users')
    .select('id, username, avatar_url')
    .in('id', actorIds)
  if (profilesError) {
    console.error('[friends-activity] profiles query failed:', profilesError.message)
    return []
  }
  const profileById = new Map((profiles ?? []).map(profile => [profile.id, profile]))

  const byUser = new Map<string, FriendActivity>()
  for (const row of friendLogs.data ?? []) {
    const profile = profileById.get(row.user_id)
    if (!profile) continue
    byUser.set(row.user_id, {
      username: profile.username,
      avatar_url: profile.avatar_url,
      rating: null,
      logged: true,
    })
  }
  for (const row of friendRatings.data ?? []) {
    const profile = profileById.get(row.user_id)
    if (!profile) continue
    const existing = byUser.get(row.user_id)
    if (existing) existing.rating = row.rating
    else byUser.set(row.user_id, {
      username: profile.username,
      avatar_url: profile.avatar_url,
      rating: row.rating,
      logged: false,
    })
  }
  return [...byUser.values()]
}
