import { createSupabaseAdminClient } from './supabase-server'

export type MatchStats = {
  watchers: number
  likes: number
  avgRating: number | null
}

// Batched engagement stats for a set of match cards — one query per summary
// table (all trigger-maintained: match_watch_summary + match_rating_summary
// in migrate.sql, match_like_summary in migrate-likes-summary.sql), never a
// per-match count. Matches with no row simply have zero activity.
export async function getMatchStats(matchIds: string[]): Promise<Record<string, MatchStats>> {
  if (matchIds.length === 0) return {}
  const supabase = createSupabaseAdminClient()

  const [watchRes, likeRes, ratingRes] = await Promise.all([
    supabase.from('match_watch_summary').select('match_id, total_watchers').in('match_id', matchIds),
    supabase.from('match_like_summary').select('match_id, total_likes').in('match_id', matchIds),
    supabase.from('match_rating_summary').select('match_id, avg_rating, total_ratings').in('match_id', matchIds),
  ])
  // match_like_summary only exists after its migration runs — surface that
  // loudly instead of silently showing 0 likes forever (same lesson as the
  // search RPCs).
  if (likeRes.error) console.error('[match-stats] match_like_summary query failed:', likeRes.error.message)

  const stats: Record<string, MatchStats> = {}
  const ensure = (id: string) => (stats[id] ??= { watchers: 0, likes: 0, avgRating: null })

  for (const row of watchRes.data ?? []) ensure(row.match_id).watchers = row.total_watchers
  for (const row of likeRes.data ?? []) ensure(row.match_id).likes = row.total_likes
  // A summary row with total_ratings = 0 (all ratings deleted) stores
  // avg_rating = 0 as a placeholder — that is "no ratings", not a 0-star avg.
  for (const row of ratingRes.data ?? []) {
    ensure(row.match_id).avgRating = row.total_ratings > 0 ? row.avg_rating : null
  }

  return stats
}
