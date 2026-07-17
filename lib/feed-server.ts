import { createSupabaseAdminClient } from '@/lib/supabase-server'
import type { FeedItem, FeedPageResult } from '@/lib/feed-types'

const PAGE_SIZE = 20
const SOURCE_LIMIT = 28

const MATCH_SELECT = `
  id, home_score, away_score,
  home_team:teams!matches_home_team_id_fkey(name),
  away_team:teams!matches_away_team_id_fkey(name),
  season:seasons(competition:competitions(name))
`

type EmbeddedUser = { id: string; username: string; avatar_url: string | null }
type EmbeddedMatch = {
  id: string
  home_score: number | null
  away_score: number | null
  home_team: { name: string } | null
  away_team: { name: string } | null
  season: { competition: { name: string } | null } | null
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

function finishPage(items: FeedItem[]): FeedPageResult {
  const sorted = items
    .sort((a, b) => b.at.localeCompare(a.at) || ((b.likes ?? 0) - (a.likes ?? 0)))
    .slice(0, PAGE_SIZE)
  return {
    items: sorted,
    nextCursor: sorted.length === PAGE_SIZE ? sorted[sorted.length - 1].at : null,
  }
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
}: {
  followedIds: string[]
  cursor?: string
  userId: string | null
}): Promise<FeedPageResult> {
  if (followedIds.length === 0) return { items: [], nextCursor: null }
  const supabase = createSupabaseAdminClient()

  let logsQuery = supabase
    .from('user_match_logs')
    .select(`watched_at, user:users(id, username, avatar_url), match:matches(${MATCH_SELECT})`)
    .in('user_id', followedIds)
    .order('watched_at', { ascending: false })
    .limit(SOURCE_LIMIT)
  let ratingsQuery = supabase
    .from('user_match_ratings')
    .select(`rating, created_at, user:users(id, username, avatar_url), match:matches(${MATCH_SELECT})`)
    .in('user_id', followedIds)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)
  let reviewsQuery = supabase
    .from('comments')
    .select(`id, body, created_at, likes_count, match_reference, user:users(id, username, avatar_url), match:matches(${MATCH_SELECT})`)
    .in('user_id', followedIds)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)
  let postsQuery = supabase
    .from('posts')
    .select(`id, body, created_at, likes_count, user:users(id, username, avatar_url), match:matches(${MATCH_SELECT})`)
    .in('user_id', followedIds)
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

  if (posts.error) console.error('[feed] posts query failed:', posts.error.message)
  for (const row of (posts.data ?? []) as unknown as {
    id: string
    body: string
    created_at: string
    likes_count: number
    match_reference: 'stats' | 'lineups' | null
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
      likedByMe: false,
    })
  }

  const page = finishPage(items)
  return { ...page, items: await markLikes(page.items, userId) }
}

export async function getDiscoverFeedPage({
  excludeIds,
  cursor,
  userId,
}: {
  excludeIds: string[]
  cursor?: string
  userId: string | null
}): Promise<FeedPageResult> {
  const supabase = createSupabaseAdminClient()
  let reviewsQuery = supabase
    .from('comments')
    .select(`id, body, created_at, likes_count, user_id, user:users(id, username, avatar_url), match:matches(${MATCH_SELECT})`)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)
  let postsQuery = supabase
    .from('posts')
    .select(`id, body, created_at, likes_count, match_reference, user_id, user:users(id, username, avatar_url), match:matches(${MATCH_SELECT})`)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(SOURCE_LIMIT)

  if (cursor) {
    reviewsQuery = reviewsQuery.lt('created_at', cursor)
    postsQuery = postsQuery.lt('created_at', cursor)
  }

  const [reviews, posts] = await Promise.all([reviewsQuery, postsQuery])
  if (posts.error) console.error('[feed] discover posts query failed:', posts.error.message)
  const excluded = new Set(excludeIds)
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
      likedByMe: false,
    })
  }

  const page = finishPage(items)
  return { ...page, items: await markLikes(page.items, userId) }
}
