import { createSupabaseAdminClient } from '@/lib/supabase-server'
import Link from './LocaleLink'
import { accentFor } from '@/lib/palette'

type Locale = 'en' | 'tr'
type Profile = { username: string; avatar_url: string | null }
type Match = {
  id: string
  home_team: { name: string } | null
  away_team: { name: string } | null
}
type Review = {
  id: string
  body: string
  likes_count: number
  created_at: string
  user: Profile | null
  match: Match | null
}
type Post = {
  id: string
  body: string
  likes_count: number
  created_at: string
  user: Profile | null
}
type ListRow = {
  id: string
  name: string
  description: string | null
  created_at: string
  user: Profile | null
}

const text = {
  en: {
    reviews: 'Popular reviews',
    reviewsSub: 'The sharpest match takes from the community',
    posts: 'Talking points',
    postsSub: 'Football thoughts beyond a single match',
    lists: 'Popular lists',
    allReviews: 'Open feed',
    allPosts: 'See every post',
    allLists: 'Browse lists',
    writeTitle: 'What is on your football mind?',
    writeBody: 'Share a general post, or tag a match when it belongs to one.',
    write: 'Write a post',
    emptyReviews: 'Great reviews will appear here as the community rates matches.',
    emptyPosts: 'Start the conversation with the first general football post.',
    emptyLists: 'Curated match collections will appear here.',
    likes: 'likes',
    matches: 'matches',
  },
  tr: {
    reviews: 'Beğenilen yorumlar',
    reviewsSub: 'Topluluğun maçlara dair en güçlü yorumları',
    posts: 'Futbol gündemi',
    postsSub: 'Tek bir maça bağlı olmayan futbol sohbetleri',
    lists: 'Popüler listeler',
    allReviews: 'Akışı aç',
    allPosts: 'Tüm paylaşımlar',
    allLists: 'Listelere göz at',
    writeTitle: 'Futbola dair aklında ne var?',
    writeBody: 'Genel bir paylaşım yap veya konu bir maçsa o maçı etiketle.',
    write: 'Paylaşım yaz',
    emptyReviews: 'Topluluk maçları yorumladıkça öne çıkan görüşler burada görünecek.',
    emptyPosts: 'İlk genel futbol paylaşımıyla sohbeti başlat.',
    emptyLists: 'Üyelerin derlediği maç koleksiyonları burada görünecek.',
    likes: 'beğeni',
    matches: 'maç',
  },
} as const

function relativeDate(value: string, locale: Locale) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000))
  if (days === 0) return locale === 'tr' ? 'bugün' : 'today'
  if (days === 1) return locale === 'tr' ? 'dün' : 'yesterday'
  return locale === 'tr' ? `${days} gün önce` : `${days} days ago`
}

async function getEditorialData() {
  const supabase = createSupabaseAdminClient()
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString()

  const [reviewResult, postResult, listResult] = await Promise.all([
    supabase
      .from('comments')
      .select(`
        id, body, likes_count, created_at,
        user:users!inner(username, avatar_url, is_test, is_editorial),
        match:matches(
          id,
          home_team:teams!matches_home_team_id_fkey(name),
          away_team:teams!matches_away_team_id_fkey(name)
        )
      `)
      .is('parent_id', null)
      .eq('user.is_test', false)
      .eq('user.is_editorial', false)
      .gte('created_at', since)
      .order('likes_count', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('posts')
      .select('id, body, likes_count, created_at, user:users!inner(username, avatar_url, is_test, is_editorial)')
      .is('parent_id', null)
      .eq('user.is_test', false)
      .eq('user.is_editorial', false)
      .is('match_id', null)
      .gte('created_at', since)
      .order('likes_count', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(4),
    supabase
      .from('user_lists')
      .select('id, name, description, created_at, user:users!user_lists_user_profile_fkey!inner(username, avatar_url, is_test, is_editorial)')
      .eq('is_public', true)
      .eq('user.is_test', false)
      .eq('user.is_editorial', false)
      .order('created_at', { ascending: false })
      .limit(20),
  ])

  if (reviewResult.error) console.error('[home] popular reviews failed:', reviewResult.error.message)
  if (postResult.error) console.error('[home] talking points failed:', postResult.error.message)
  if (listResult.error) console.error('[home] community lists failed:', listResult.error.message)

  const lists = (listResult.data ?? []) as unknown as ListRow[]
  const listIds = lists.map(list => list.id)
  const [likeResult, matchResult] = listIds.length
    ? await Promise.all([
        supabase.from('list_likes').select('list_id').in('list_id', listIds),
        supabase.from('user_list_matches').select('list_id').in('list_id', listIds),
      ])
    : [{ data: [] }, { data: [] }]

  if ('error' in likeResult && likeResult.error) {
    console.error('[home] list likes failed:', likeResult.error.message)
  }
  if ('error' in matchResult && matchResult.error) {
    console.error('[home] list matches failed:', matchResult.error.message)
  }

  const likes = new Map<string, number>()
  const matches = new Map<string, number>()
  for (const row of likeResult.data ?? []) likes.set(row.list_id, (likes.get(row.list_id) ?? 0) + 1)
  for (const row of matchResult.data ?? []) matches.set(row.list_id, (matches.get(row.list_id) ?? 0) + 1)

  const rankedLists = lists
    .map(list => ({ ...list, likeCount: likes.get(list.id) ?? 0, matchCount: matches.get(list.id) ?? 0 }))
    .sort((a, b) => (b.likeCount - a.likeCount) || (b.matchCount - a.matchCount) || b.created_at.localeCompare(a.created_at))
    .slice(0, 3)

  return {
    reviews: (reviewResult.data ?? []) as unknown as Review[],
    posts: (postResult.data ?? []) as unknown as Post[],
    lists: rankedLists,
  }
}

function Avatar({ user }: { user: Profile }) {
  if (user.avatar_url) {
    return <img src={user.avatar_url} alt="" width={30} height={30} className="editorial-avatar" />
  }
  return (
    <span className="editorial-avatar editorial-avatar-fallback" style={{ background: accentFor(user.username) }}>
      {user.username.slice(0, 1).toUpperCase()}
    </span>
  )
}

export default async function CommunityEditorial({ locale }: { locale: Locale }) {
  const t = text[locale]
  const { reviews, posts, lists } = await getEditorialData()

  return (
    <section className="editorial-section">
      <div className="container">
        <div className="quick-post">
          <div>
            <strong>{t.writeTitle}</strong>
            <span>{t.writeBody}</span>
          </div>
          <Link href="/feed?compose=1" className="quick-post-action">
            <span aria-hidden="true">＋</span> {t.write}
          </Link>
        </div>

        <div className="editorial-grid">
          <div className="editorial-reviews">
            <header className="editorial-header">
              <div>
                <h2>{t.reviews}</h2>
                <p>{t.reviewsSub}</p>
              </div>
              <Link href="/feed?tab=discover">{t.allReviews} →</Link>
            </header>

            {reviews.length === 0 ? (
              <div className="editorial-empty">{t.emptyReviews}</div>
            ) : reviews.map(review => review.user && review.match && (
              <article className="editorial-review" key={review.id}>
                <div className="editorial-match-mark" aria-hidden="true">
                  {review.match.home_team?.name.slice(0, 1)}{review.match.away_team?.name.slice(0, 1)}
                </div>
                <div>
                  <Link href={`/match/${review.match.id}`} className="editorial-match-title">
                    {review.match.home_team?.name ?? '—'} <span>–</span> {review.match.away_team?.name ?? '—'}
                  </Link>
                  <Link href={`/members/${review.user.username}`} className="editorial-author">
                    <Avatar user={review.user} />
                    <strong>@{review.user.username}</strong>
                    <span>· {relativeDate(review.created_at, locale)}</span>
                  </Link>
                  <p>{review.body}</p>
                  <small>♥ {review.likes_count} {t.likes}</small>
                </div>
              </article>
            ))}
          </div>

          <aside className="editorial-sidebar">
            <div>
              <header className="editorial-header">
                <div>
                  <h2>{t.posts}</h2>
                  <p>{t.postsSub}</p>
                </div>
                <Link href="/feed">{t.allPosts} →</Link>
              </header>
              {posts.length === 0 ? (
                <div className="editorial-empty compact">{t.emptyPosts}</div>
              ) : posts.map(post => post.user && (
                <article className="editorial-post" key={post.id}>
                  <Link href={`/members/${post.user.username}`}>
                    <Avatar user={post.user} />
                    <strong>@{post.user.username}</strong>
                  </Link>
                  <p>{post.body}</p>
                  <small>{relativeDate(post.created_at, locale)} · ♥ {post.likes_count}</small>
                </article>
              ))}
            </div>

            <div>
              <header className="editorial-header">
                <div><h2>{t.lists}</h2></div>
                <Link href="/lists">{t.allLists} →</Link>
              </header>
              {lists.length === 0 ? (
                <div className="editorial-empty compact">{t.emptyLists}</div>
              ) : lists.map((list, index) => (
                <article className="editorial-list" key={list.id}>
                  <span className="editorial-list-number">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <Link href={`/lists/${list.id}`}><strong>{list.name}</strong></Link>
                    {list.description && <p>{list.description}</p>}
                    <small>@{list.user?.username} · {list.matchCount} {t.matches} · ♥ {list.likeCount}</small>
                  </div>
                </article>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </section>
  )
}
