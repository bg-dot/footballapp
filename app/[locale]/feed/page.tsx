import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { timeAgo } from '@/lib/format'
import { accentFor } from '@/lib/palette'
import LikeCommentButton from '@/components/LikeCommentButton'
import LikePostButton from '@/components/LikePostButton'
import PostComposer from '@/components/PostComposer'
import FollowSuggestions, { getFollowSuggestions, type SuggestedUser } from '@/components/FollowSuggestions'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import Link from '@/components/LocaleLink'

export const dynamic = 'force-dynamic'

type FeedItem = {
  key: string
  type: 'logged' | 'rated' | 'commented' | 'posted'
  at: string
  user: { username: string; avatar_url: string | null }
  match: {
    id: string
    home: string
    away: string
    home_score: number | null
    away_score: number | null
    competition: string | null
  } | null
  rating?: number
  body?: string
  likes?: number
  comment_id?: string
  post_id?: string
}

const MATCH_SELECT = `
  id, home_score, away_score,
  home_team:teams!matches_home_team_id_fkey(name),
  away_team:teams!matches_away_team_id_fkey(name),
  season:seasons(competition:competitions(name))
`

function toFeedMatch(m: any): FeedItem['match'] {
  if (!m) return null
  return {
    id: m.id,
    home: m.home_team?.name ?? '—',
    away: m.away_team?.name ?? '—',
    home_score: m.home_score,
    away_score: m.away_score,
    competition: m.season?.competition?.name ?? null,
  }
}

async function getFollowingFeed(followedIds: string[]): Promise<FeedItem[]> {
  if (followedIds.length === 0) return []
  const supabase = createSupabaseAdminClient()

  const [logs, ratings, comments, posts] = await Promise.all([
    supabase
      .from('user_match_logs')
      .select(`watched_at, user:users(username, avatar_url), match:matches(${MATCH_SELECT})`)
      .in('user_id', followedIds)
      .order('watched_at', { ascending: false })
      .limit(20),
    supabase
      .from('user_match_ratings')
      .select(`rating, created_at, user:users(username, avatar_url), match:matches(${MATCH_SELECT})`)
      .in('user_id', followedIds)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('comments')
      .select(`id, body, created_at, likes_count, user:users(username, avatar_url), match:matches(${MATCH_SELECT})`)
      .in('user_id', followedIds)
      .is('parent_id', null)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('posts')
      .select(`id, body, created_at, likes_count, user:users(username, avatar_url), match:matches(${MATCH_SELECT})`)
      .in('user_id', followedIds)
      .is('parent_id', null)
      .order('created_at', { ascending: false })
      .limit(20),
  ])

  const items: FeedItem[] = []
  for (const r of (logs.data ?? []) as any[]) {
    if (!r.user) continue
    items.push({
      key: `log-${r.user.username}-${r.match?.id}-${r.watched_at}`,
      type: 'logged', at: r.watched_at, user: r.user, match: toFeedMatch(r.match),
    })
  }
  for (const r of (ratings.data ?? []) as any[]) {
    if (!r.user) continue
    items.push({
      key: `rate-${r.user.username}-${r.match?.id}-${r.created_at}`,
      type: 'rated', at: r.created_at, user: r.user, match: toFeedMatch(r.match),
      rating: Math.round(r.rating / 2),
    })
  }
  for (const r of (comments.data ?? []) as any[]) {
    if (!r.user) continue
    items.push({
      key: `comment-${r.id}`,
      type: 'commented', at: r.created_at, user: r.user, match: toFeedMatch(r.match),
      body: r.body, likes: r.likes_count, comment_id: r.id,
    })
  }
  // posts only exists after migrate-posts.sql runs; a missing table just
  // means zero rows here, but log so it's diagnosable (search-RPC lesson)
  if (posts.error) console.error('[feed] posts query failed:', posts.error.message)
  for (const r of (posts.data ?? []) as any[]) {
    if (!r.user) continue
    items.push({
      key: `post-${r.id}`,
      type: 'posted', at: r.created_at, user: r.user, match: toFeedMatch(r.match),
      body: r.body, likes: r.likes_count, post_id: r.id,
    })
  }

  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30)
}

async function getDiscoverFeed(excludeIds: string[]): Promise<FeedItem[]> {
  const supabase = createSupabaseAdminClient()

  // Recent window, then surface the most-liked voices you don't follow yet —
  // reviews and takes compete in the same ranking
  const [comments, posts] = await Promise.all([
    supabase
      .from('comments')
      .select(`id, body, created_at, likes_count, user_id, user:users(username, avatar_url), match:matches(${MATCH_SELECT})`)
      .is('parent_id', null)
      .order('created_at', { ascending: false })
      .limit(60),
    supabase
      .from('posts')
      .select(`id, body, created_at, likes_count, user_id, user:users(username, avatar_url), match:matches(${MATCH_SELECT})`)
      .is('parent_id', null)
      .order('created_at', { ascending: false })
      .limit(60),
  ])
  if (posts.error) console.error('[feed] posts query failed:', posts.error.message)

  const exclude = new Set(excludeIds)
  const rows = [
    ...((comments.data ?? []) as any[]).map(r => ({ ...r, _kind: 'comment' as const })),
    ...((posts.data ?? []) as any[]).map(r => ({ ...r, _kind: 'post' as const })),
  ]
  return rows
    .filter(r => r.user && !exclude.has(r.user_id))
    .sort((a, b) => (b.likes_count - a.likes_count) || b.created_at.localeCompare(a.created_at))
    .slice(0, 30)
    .map(r => r._kind === 'comment'
      ? {
          key: `comment-${r.id}`,
          type: 'commented' as const, at: r.created_at, user: r.user,
          match: toFeedMatch(r.match), body: r.body, likes: r.likes_count, comment_id: r.id,
        }
      : {
          key: `post-${r.id}`,
          type: 'posted' as const, at: r.created_at, user: r.user,
          match: toFeedMatch(r.match), body: r.body, likes: r.likes_count, post_id: r.id,
        })
}


function matchLabel(match: FeedItem['match']): string {
  if (!match) return 'a match'
  if (match.home_score !== null && match.away_score !== null) {
    return `${match.home} ${match.home_score}–${match.away_score} ${match.away}`
  }
  return `${match.home} vs ${match.away}`
}

function FeedCard({ item, likedByMe }: { item: FeedItem; likedByMe: boolean }) {
  const verb =
    item.type === 'logged' ? 'watched' :
    item.type === 'rated' ? 'rated' :
    item.type === 'posted' ? (item.match ? 'on' : 'shared a take') : 'reviewed'
  const accent = accentFor(item.user.username)

  return (
    <div style={{
      background: '#1e1e1e',
      border: '1px solid #2e2e2e',
      borderLeft: `3px solid ${accent}`,
      borderRadius: '8px',
      padding: '16px 18px',
      marginBottom: '12px',
    }}>
      {/* Who · what · when */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
        <Link href={`/members/${item.user.username}`} style={{ flexShrink: 0 }}>
          {item.user.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.user.avatar_url} alt="" style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
          ) : (
            <span style={{
              width: 36, height: 36, borderRadius: '50%', background: accent,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '14px', color: '#fff', fontWeight: 700,
            }}>
              {item.user.username[0]?.toUpperCase()}
            </span>
          )}
        </Link>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '14px' }}>
            <Link href={`/members/${item.user.username}`} style={{ color: '#e6e0d4', fontWeight: 700 }}>
              {item.user.username}
            </Link>
            <span style={{ color: '#8a8278' }}> {verb} </span>
            {item.match ? (
              <Link href={`/match/${item.match.id}`} style={{ color: '#ddd8cc', fontWeight: 600 }}>
                {matchLabel(item.match)}
              </Link>
            ) : item.type !== 'posted' ? (
              <span style={{ color: '#8a8278' }}>a match</span>
            ) : null}
          </div>
          <div style={{ fontSize: '11px', color: '#525050', marginTop: '1px' }}>
            {timeAgo(item.at)}
            {item.match?.competition && <span> · {item.match.competition}</span>}
          </div>
        </div>
        {item.type === 'rated' && item.rating !== undefined && (
          <span style={{ color: '#c8a040', fontSize: '14px', letterSpacing: '1px', whiteSpace: 'nowrap' }}>
            {'★'.repeat(item.rating)}<span style={{ color: '#3a3a3a' }}>{'★'.repeat(5 - item.rating)}</span>
          </span>
        )}
      </div>

      {/* Review text */}
      {item.body && (
        <p style={{ fontSize: '14px', color: '#c4beb2', lineHeight: 1.65, margin: '10px 0 0 47px' }}>
          {item.body.length > 280 ? item.body.slice(0, 280) + '…' : item.body}
        </p>
      )}

      {/* Social row */}
      {item.type === 'commented' && item.comment_id && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px', margin: '10px 0 0 47px' }}>
          <LikeCommentButton
            commentId={item.comment_id}
            initialCount={item.likes ?? 0}
            initialLiked={likedByMe}
          />
          {item.match && (
            <Link href={`/match/${item.match.id}`} style={{ fontSize: '12px', color: '#6a665c' }}>
              💬 Join the discussion
            </Link>
          )}
        </div>
      )}
      {item.type === 'posted' && item.post_id && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px', margin: '10px 0 0 47px' }}>
          <LikePostButton
            postId={item.post_id}
            initialCount={item.likes ?? 0}
            initialLiked={likedByMe}
          />
        </div>
      )}
    </div>
  )
}

export default async function FeedPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ tab?: string; compose?: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const f = dict.pages.feed
  const { tab: tabParam, compose } = await searchParams

  const authClient = await createSupabaseServerClient()
  const { data: { user } } = await authClient.auth.getUser()

  let followedIds: string[] = []
  if (user) {
    const supabase = createSupabaseAdminClient()
    const { data } = await supabase
      .from('user_follows')
      .select('following_id')
      .eq('follower_id', user.id)
    followedIds = (data ?? []).map(r => r.following_id)
  }

  // Signed-out users (or users following no one) land on Discover
  const tab = tabParam === 'discover' || !user || followedIds.length === 0
    ? 'discover'
    : 'following'

  const items = tab === 'following'
    ? await getFollowingFeed(followedIds)
    : await getDiscoverFeed(user ? [...followedIds, user.id] : [])

  // New accounts following no one get concrete people to follow, not just
  // an empty tab pointing at Discover.
  let suggestions: SuggestedUser[] = []
  if (user && followedIds.length === 0) {
    const supabase = createSupabaseAdminClient()
    const { data: me } = await supabase
      .from('users')
      .select('favorite_team_id')
      .eq('id', user.id)
      .maybeSingle()
    suggestions = await getFollowSuggestions(user.id, me?.favorite_team_id ?? null, 4, locale)
  }

  // Which of these reviews/takes has the signed-in user already liked?
  let likedIds = new Set<string>()
  let likedPostIds = new Set<string>()
  const commentIds = items.map(i => i.comment_id).filter((id): id is string => !!id)
  const postIds = items.map(i => i.post_id).filter((id): id is string => !!id)
  if (user && (commentIds.length > 0 || postIds.length > 0)) {
    const supabase = createSupabaseAdminClient()
    const [commentLikes, postLikes] = await Promise.all([
      commentIds.length > 0
        ? supabase.from('comment_likes').select('comment_id').eq('user_id', user.id).in('comment_id', commentIds)
        : Promise.resolve({ data: [] as { comment_id: string }[] }),
      postIds.length > 0
        ? supabase.from('post_likes').select('post_id').eq('user_id', user.id).in('post_id', postIds)
        : Promise.resolve({ data: [] as { post_id: string }[] }),
    ])
    likedIds = new Set((commentLikes.data ?? []).map(l => l.comment_id))
    likedPostIds = new Set((postLikes.data ?? []).map(l => l.post_id))
  }

  const tabStyle = (active: boolean) => ({
    padding: '8px 18px',
    borderRadius: '4px',
    fontSize: '13px',
    fontWeight: 600,
    textDecoration: 'none',
    color: active ? '#1a1a1a' : '#8a8278',
    background: active ? '#c8782a' : '#222222',
    border: `1px solid ${active ? '#c8782a' : '#2e2e2e'}`,
  })

  return (
    <div className="container" style={{ padding: '48px 20px', maxWidth: '720px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '8px' }}>
        {f.title}
      </h1>
      <p style={{ fontSize: '14px', color: '#8a8278', marginBottom: '24px' }}>
        {tab === 'following' ? f.followingDesc : f.discoverDesc}
      </p>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '24px' }}>
        <Link href="/feed" style={tabStyle(tab === 'following')}>{f.following}</Link>
        <Link href="/feed?tab=discover" style={tabStyle(tab === 'discover')}>{f.discover}</Link>
      </div>

      {user && (
        <PostComposer autoFocus={compose === '1'} t={{
          placeholder: f.composerPlaceholder,
          post: f.composerPost,
          tagMatch: f.composerTagMatch,
          removeTag: f.composerRemoveTag,
        }} />
      )}

      {suggestions.length > 0 && (
        <div style={{ marginBottom: '28px' }}>
          <div style={{ fontSize: '13px', fontWeight: 700, color: '#eee8dc', marginBottom: '10px' }}>
            {f.peopleToFollow}
          </div>
          <FollowSuggestions users={suggestions} />
        </div>
      )}

      {items.length === 0 ? (
        <div style={{
          background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
          padding: '32px', textAlign: 'center', color: '#8a8278', fontSize: '14px',
        }}>
          {tab === 'following' ? (
            user ? (
              <>
                {f.emptyFollowingPrefix}<Link href="/feed?tab=discover" style={{ color: '#c8782a' }}>{f.browseDiscover}</Link>{f.emptyFollowingSuffix}
              </>
            ) : (
              <>
                <Link href="/login" style={{ color: '#c8782a' }}>{f.signIn}</Link>{f.signInSuffix}
              </>
            )
          ) : (
            f.emptyDiscover
          )}
        </div>
      ) : (
        items.map(item => (
          <FeedCard
            key={item.key}
            item={item}
            likedByMe={
              item.type === 'posted'
                ? !!item.post_id && likedPostIds.has(item.post_id)
                : !!item.comment_id && likedIds.has(item.comment_id)
            }
          />
        ))
      )}
    </div>
  )
}
