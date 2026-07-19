import { createSupabaseAdminClient } from '@/lib/supabase-server'
import type { ContentAnchor, FeedItem, FeedPageResult, LineupPlayerAnchor, MatchStatAnchor } from '@/lib/feed-types'
import { buildFeedPage } from '@/lib/feed-ranking'

const SOURCE_LIMIT = 28

const MATCH_SELECT = `
  id, home_score, away_score,
  home_team:teams!matches_home_team_id_fkey(name),
  away_team:teams!matches_away_team_id_fkey(name),
  season:seasons(competition:competitions(name))
`

type EmbeddedUser = { id: string; username: string; avatar_url: string | null; is_editorial?: boolean }
type EmbeddedMatch = {
  id: string
  home_score: number | null
  away_score: number | null
  home_team: { name: string } | null
  away_team: { name: string } | null
  season: { competition: { name: string } | null } | null
}

type EmbeddedAnchor = {
  kind: 'match_stat' | 'lineup_player'
  source_key: string | null
  player_id: string | null
  snapshot: unknown
}

function toAnchor(value: EmbeddedAnchor | EmbeddedAnchor[] | null): ContentAnchor | null {
  const anchor = Array.isArray(value) ? value[0] : value
  if (!anchor || !anchor.snapshot || typeof anchor.snapshot !== 'object') return null
  if (anchor.kind === 'match_stat' && anchor.source_key) {
    return {
      kind: 'match_stat',
      sourceKey: anchor.source_key,
      playerId: null,
      snapshot: anchor.snapshot as MatchStatAnchor['snapshot'],
    }
  }
  if (anchor.kind === 'lineup_player' && anchor.player_id) {
    return {
      kind: 'lineup_player',
      sourceKey: null,
      playerId: anchor.player_id,
      snapshot: anchor.snapshot as LineupPlayerAnchor['snapshot'],
    }
  }
  return null
}

function toMatch(match: EmbeddedMatch | null): FeedItem['match'] {
  if (!match) return null
  return {
    id: match.id,
    home: match.home_team?.name ?? '—',
    away: match.away_team?.name ?? '—',
    home_score: match.home_score,
    away_score: match.away_score,
    competition: match.season?.competition?.name ?? null,
  }
}

// Users whose content should never surface in the caller's feed: anyone they
// blocked, anyone who blocked them (mutual invisibility, same as most
// platforms), and anyone they muted (one-directional — the muted user is
// never told). Computed once per request and threaded into both feed pages.
export async function getHiddenUserIds(userId: string | null): Promise<string[]> {
  if (!userId) return []
  const supabase = createSupabaseAdminClient()
  const [blockedByMe, blockedMe, mutedByMe] = await Promise.all([
    supabase.from('blocked_users').select('blocked_id').eq('blocker_id', userId),
    supabase.from('blocked_users').select('blocker_id').eq('blocked_id', userId),
    supabase.from('muted_users').select('muted_id').eq('muter_id', userId),
  ])
  const ids = new Set<string>()
  for (const row of (blockedByMe.data ?? []) as { blocked_id: string }[]) ids.add(row.blocked_id)
  for (const row of (blockedMe.data ?? []) as { blocker_id: string }[]) ids.add(row.blocker_id)
  for (const row of (mutedByMe.data ?? []) as { muted_id: string }[]) ids.add(row.muted_id)
  return [...ids]
}

async function markLikes(items: FeedItem[], userId: string | null): Promise<FeedItem[]> {
  if (!userId || items.length === 0) return items
  const supabase = createSupabaseAdminClient()
  const commentIds = items.flatMap(item => item.commentId ? [item.commentId] : [])
  const postIds = items.flatMap(item => item.postId ? [item.postId] : [])

  const [commentResult, postResult] = await Promise.all([
    commentIds.length
      ? supabase.from('comment_likes').select('comment_id').eq('user_id', userId).in('comment_id', commentIds)
      : Promise.resolve({ data: [] as { comment_id: string }[] }),
    postIds.length
      ? supabase.from('post_likes').select('post_id').eq('user_id', userId).in('post_id', postIds)
      : Promise.resolve({ data: [] as { post_id: string }[] }),
  ])
  const likedComments = new Set((commentResult.data ?? []).map(row => row.comment_id))
  const likedPosts = new Set((postResult.data ?? []).map(row => row.post_id))
  return items.map(item => ({
    ...item,
    likedByMe: item.commentId
      ? likedComments.has(item.commentId)
      : item.postId
        ? likedPosts.has(item.postId)
        : false,
  }))
}

export async function getFollowingFeedPage({
  followedIds,
  cursor,
  userId,
  hiddenUserIds = [],
}: {
  followedIds: string[]
  cursor?: string
  userId: string | null
  hiddenUserIds?: string[]
}): Promise<FeedPageResult> {
  const hidden = new Set(hiddenUserIds)
  const visibleFollowedIds = followedIds.filter(id => !hidden.has(id))
  if (visibleFollowedIds.length === 0) return { items: [], nextCursor: null }
  const supabase = createSupabaseAdminClient()

  let logsQuery = supabase
    .from('user_match_logs')
    .select(`watched_at, user:users(id, username, avatar_url, is_editorial), match:matches(${MATCH_SELECT})`)
    .in('user_id', visibleFollowedIds)
    .order('watched_at', { ascending: false })
    .limit(SOURCE_LIMIT)
  let ratingsQuery = supabase
    .from('user_match_ratings')
    .select(`rating, created_at, user:users(id, username, avatar_url, is_editorial), match:matches(${MATCH_SELECT})`)
    .in('user_id', visibleFollowedIds)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)
  let reviewsQuery = supabase
    .from('comments')
    .select(`id, body, created_at, likes_count, user:users(id, username, avatar_url, is_editorial), match:matches(${MATCH_SELECT})`)
    .in('user_id', visibleFollowedIds)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)
  let postsQuery = supabase
    .from('posts')
    .select(`id, body, created_at, likes_count, match_reference, anchor:content_anchors(kind, source_key, player_id, snapshot), user:users(id, username, avatar_url, is_editorial), match:matches(${MATCH_SELECT})`)
    .in('user_id', visibleFollowedIds)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (cursor) {
    logsQuery = logsQuery.lt('watched_at', cursor)
    ratingsQuery = ratingsQuery.lt('created_at', cursor)
    reviewsQuery = reviewsQuery.lt('created_at', cursor)
    postsQuery = postsQuery.lt('created_at', cursor)
  }

  const [logs, ratings, reviews, posts] = await Promise.all([
    logsQuery, ratingsQuery, reviewsQuery, postsQuery,
  ])
  if (logs.error) console.error('[feed] logs query failed:', logs.error.message)
  if (ratings.error) console.error('[feed] ratings query failed:', ratings.error.message)
  if (reviews.error) console.error('[feed] reviews query failed:', reviews.error.message)
  if (posts.error) console.error('[feed] posts query failed:', posts.error.message)
  if ([logs, ratings, reviews, posts].every(result => result.error)) {
    throw new Error('All following feed sources are unavailable')
  }
  const items: FeedItem[] = []

  for (const row of (logs.data ?? []) as unknown as {
    watched_at: string
    user: EmbeddedUser | null
    match: EmbeddedMatch | null
  }[]) {
    if (!row.user || !row.match) continue
    items.push({
      key: `watched-${row.user.id}-${row.match.id}-${row.watched_at}`,
      type: 'watched',
      at: row.watched_at,
      user: row.user,
      match: toMatch(row.match),
      likedByMe: false,
    })
  }

  for (const row of (ratings.data ?? []) as unknown as {
    rating: number
    created_at: string
    user: EmbeddedUser | null
    match: EmbeddedMatch | null
  }[]) {
    if (!row.user || !row.match) continue
    items.push({
      key: `rated-${row.user.id}-${row.match.id}-${row.created_at}`,
      type: 'rated',
      at: row.created_at,
      user: row.user,
      match: toMatch(row.match),
      rating: Math.round(row.rating / 2),
      likedByMe: false,
    })
  }

  for (const row of (reviews.data ?? []) as unknown as {
    id: string
    body: string
    created_at: string
    likes_count: number
    user: EmbeddedUser | null
    match: EmbeddedMatch | null
  }[]) {
    if (!row.user || !row.match) continue
    items.push({
      key: `review-${row.id}`,
      type: 'review',
      at: row.created_at,
      user: row.user,
      match: toMatch(row.match),
      body: row.body,
      likes: row.likes_count,
      commentId: row.id,
      likedByMe: false,
    })
  }

  for (const row of (posts.data ?? []) as unknown as {
    id: string
    body: string
    created_at: string
    likes_count: number
    match_reference: 'stats' | 'lineups' | null
    anchor: EmbeddedAnchor | EmbeddedAnchor[] | null
    user: EmbeddedUser | null
    match: EmbeddedMatch | null
  }[]) {
    if (!row.user) continue
    items.push({
      key: `post-${row.id}`,
      type: 'post',
      at: row.created_at,
      user: row.user,
      match: toMatch(row.match),
      body: row.body,
      likes: row.likes_count,
      postId: row.id,
      matchReference: row.match_reference,
      anchor: toAnchor(row.anchor),
      likedByMe: false,
    })
  }

  const page = buildFeedPage(items, 'chronological')
  return { ...page, items: await markLikes(page.items, userId) }
}

export async function getDiscoverFeedPage({
  excludeIds,
  cursor,
  userId,
  hiddenUserIds = [],
}: {
  excludeIds: string[]
  cursor?: string
  userId: string | null
  hiddenUserIds?: string[]
}): Promise<FeedPageResult> {
  const supabase = createSupabaseAdminClient()
  let reviewsQuery = supabase
    .from('comments')
    .select(`id, body, created_at, likes_count, user_id, user:users!inner(id, username, avatar_url, is_editorial, is_test), match:matches(${MATCH_SELECT})`)
    .is('parent_id', null)
    .eq('user.is_test', false)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)
  let postsQuery = supabase
    .from('posts')
    .select(`id, body, created_at, likes_count, match_reference, anchor:content_anchors(kind, source_key, player_id, snapshot), user_id, user:users!inner(id, username, avatar_url, is_editorial, is_test), match:matches(${MATCH_SELECT})`)
    .is('parent_id', null)
    .eq('user.is_test', false)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (cursor) {
    reviewsQuery = reviewsQuery.lt('created_at', cursor)
    postsQuery = postsQuery.lt('created_at', cursor)
  }

  const [reviews, posts] = await Promise.all([reviewsQuery, postsQuery])
  if (reviews.error) console.error('[feed] discover reviews query failed:', reviews.error.message)
  if (posts.error) console.error('[feed] discover posts query failed:', posts.error.message)
  if (reviews.error && posts.error) {
    throw new Error('All discover feed sources are unavailable')
  }
  const excluded = new Set([...excludeIds, ...hiddenUserIds])
  const items: FeedItem[] = []

  for (const row of (reviews.data ?? []) as unknown as {
    id: string
    body: string
    created_at: string
    likes_count: number
    user_id: string
    user: EmbeddedUser | null
    match: EmbeddedMatch | null
  }[]) {
    if (!row.user || !row.match || excluded.has(row.user_id)) continue
    items.push({
      key: `review-${row.id}`,
      type: 'review',
      at: row.created_at,
      user: row.user,
      match: toMatch(row.match),
      body: row.body,
      likes: row.likes_count,
      commentId: row.id,
      likedByMe: false,
    })
  }

  for (const row of (posts.data ?? []) as unknown as {
    id: string
    body: string
    created_at: string
    likes_count: number
    match_reference: 'stats' | 'lineups' | null
    anchor: EmbeddedAnchor | EmbeddedAnchor[] | null
    user_id: string
    user: EmbeddedUser | null
    match: EmbeddedMatch | null
  }[]) {
    if (!row.user || excluded.has(row.user_id)) continue
    items.push({
      key: `post-${row.id}`,
      type: 'post',
      at: row.created_at,
      user: row.user,
      match: toMatch(row.match),
      body: row.body,
      likes: row.likes_count,
      postId: row.id,
      matchReference: row.match_reference,
      anchor: toAnchor(row.anchor),
      likedByMe: false,
    })
  }

  const page = buildFeedPage(items, 'discover')
  return { ...page, items: await markLikes(page.items, userId) }
}
