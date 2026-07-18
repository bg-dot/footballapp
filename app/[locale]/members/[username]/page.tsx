import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import type { Metadata } from 'next'
import { timeAgo } from '@/lib/format'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { localizedAlternates } from '@/lib/i18n/metadata'
import FollowButton from '@/components/FollowButton'
import ShareButton from '@/components/ShareButton'
import Avatar from '@/components/Avatar'
import MatchPosterCard from '@/components/MatchPosterCard'
import FavoriteMatchesSection from '@/components/FavoriteMatchesSection'
import type { MatchRowData } from '@/components/MatchRow'
import { computeBadges, computeStreak, BadgeLog } from '@/lib/badges'
import { getMatchStats, type MatchStats } from '@/lib/match-stats'
import { MATCH_ROW_SELECT, teamJoins } from '@/lib/match-select'

// unstable_cache: the profile is identical for every visitor, so the ~14
// queries behind it are shared across requests for 60s instead of re-run
// per view. cache() around it still dedupes generateMetadata + page render
// within one request. Per-user state (auth, follow check) stays outside.
const getMemberProfile = cache(unstable_cache(async (username: string, locale: 'en' | 'tr' = 'en') => {
  const supabase = createSupabaseAdminClient()

  const { data: user } = await supabase
    .from('users')
    .select('id, username, bio, avatar_url, created_at')
    .eq('username', username)
    .single()

  if (!user) return null

  const matchSelect = `
    match_id,
    match:matches(${MATCH_ROW_SELECT})
  `

  const [
    logsResult, reviewsResult, listsResult,
    logCountResult, reviewCountResult,
    ratingsResult, watchlistResult, likedResult,
    followerCountResult, followingCountResult,
    badgeLogsResult, postsResult, favoritesResult,
  ] = await Promise.all([
    supabase.from('user_match_logs')
      .select(`${matchSelect}, watched_at`)
      .eq('user_id', user.id).order('watched_at', { ascending: false }).limit(12),
    supabase.from('comments')
      .select(`id, body, created_at, likes_count,
        match:matches(id, home_score, away_score, kickoff_at, status, ${teamJoins()})`)
      .eq('user_id', user.id).is('parent_id', null)
      .order('created_at', { ascending: false }).limit(10),
    supabase.from('user_lists')
      .select('id, name, description, is_public, created_at')
      .eq('user_id', user.id).eq('is_public', true)
      .order('created_at', { ascending: false }).limit(6),
    supabase.from('user_match_logs')
      .select('id', { count: 'exact', head: true }).eq('user_id', user.id),
    supabase.from('comments')
      .select('id', { count: 'exact', head: true }).eq('user_id', user.id),
    supabase.from('user_match_ratings').select('rating').eq('user_id', user.id),
    supabase.from('user_match_watchlist')
      .select(`${matchSelect}, created_at`)
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(12),
    supabase.from('user_match_likes')
      .select(`${matchSelect}, created_at`)
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(12),
    supabase.from('user_follows').select('id', { count: 'exact', head: true }).eq('following_id', user.id),
    supabase.from('user_follows').select('id', { count: 'exact', head: true }).eq('follower_id', user.id),
    supabase.from('user_match_logs')
      .select('watched_at, match:matches(kickoff_at, season:seasons(competition:competitions(slug)))')
      .eq('user_id', user.id).order('watched_at', { ascending: false }).limit(1000),
    supabase.from('posts')
      .select(`id, body, created_at, likes_count,
        match:matches(id, home_score, away_score, status, ${teamJoins()})`)
      .eq('user_id', user.id).is('parent_id', null)
      .order('created_at', { ascending: false }).limit(10),
    supabase.from('user_favorite_matches')
      .select(`match:matches(${MATCH_ROW_SELECT})`)
      .eq('user_id', user.id).order('position', { ascending: true }).limit(4),
  ])

  if (favoritesResult.error) {
    console.error('[member-profile] favorites query failed:', favoritesResult.error.message)
  }
  const favorites = ((favoritesResult.data ?? []) as any[])
    .map(r => r.match)
    .filter((m): m is MatchRowData => !!m)

  // Batched stats from the three trigger-maintained summary tables
  // (lib/match-stats.ts) — replaces a raw user_match_likes row scan that
  // pulled every like row for the visible matches and counted them in JS
  // (O(matches × likes), unbounded payload for a popular match).
  const allMatchIds = Array.from(new Set([
    ...(logsResult.data ?? []).map((r: any) => r.match_id),
    ...(watchlistResult.data ?? []).map((r: any) => r.match_id),
    ...(likedResult.data ?? []).map((r: any) => r.match_id),
    ...favorites.map(m => m.id),
  ]))

  // MatchPosterCard/PosterStatsOverlay expect the DB's raw 10-point average
  // and halve it themselves — pass rawStats straight through, not halved
  // here (this page's own StarDistribution sidebar computes its own avg
  // separately, below, from the 1-5 display scale it actually needs).
  const statsMap = await getMatchStats(allMatchIds)

  // Build rating distribution (stored as 2–10, display as 1–5)
  const ratingDist: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  for (const r of ratingsResult.data ?? []) {
    const star = Math.round(r.rating / 2)
    if (star >= 1 && star <= 5) ratingDist[star]++
  }
  const ratingTotal = (ratingsResult.data ?? []).length
  const avgRating = ratingTotal > 0
    ? (ratingsResult.data ?? []).reduce((s: number, r: any) => s + r.rating / 2, 0) / ratingTotal
    : null

  const badgeLogs: BadgeLog[] = ((badgeLogsResult.data ?? []) as any[]).map(r => ({
    watched_at: r.watched_at,
    kickoff_at: r.match?.kickoff_at ?? null,
    competition_slug: r.match?.season?.competition?.slug ?? null,
  }))

  return {
    user,
    badges: computeBadges(badgeLogs, locale),
    streak: computeStreak(badgeLogs),
    logs: (logsResult.data ?? []) as any[],
    reviews: (reviewsResult.data ?? []) as any[],
    posts: (postsResult.data ?? []) as any[],
    lists: (listsResult.data ?? []) as any[],
    watchlist: (watchlistResult.data ?? []) as any[],
    liked: (likedResult.data ?? []) as any[],
    favorites,
    logCount: logCountResult.count ?? 0,
    reviewCount: reviewCountResult.count ?? 0,
    followerCount: followerCountResult.count ?? 0,
    followingCount: followingCountResult.count ?? 0,
    ratingDist,
    ratingTotal,
    avgRating,
    statsMap,
  }
}, ['member-profile'], { revalidate: 60 }))

export async function generateMetadata(
  { params }: { params: Promise<{ username: string; locale: string }> }
): Promise<Metadata> {
  const { username, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const profile = await getMemberProfile(username, locale)
  if (!profile) return {}

  const title = `@${profile.user.username}`
  const description = locale === 'tr'
    ? `${profile.user.username} kullanıcısının 90X futbol günlüğü — ${profile.logCount} maç kaydı, ${profile.reviewCount} yorum.${profile.user.bio ? ` ${profile.user.bio}` : ''}`
    : `${profile.user.username}'s football diary on 90X — ${profile.logCount} ${
    profile.logCount === 1 ? 'match' : 'matches'
  } logged, ${profile.reviewCount} ${profile.reviewCount === 1 ? 'review' : 'reviews'}.${
    profile.user.bio ? ` ${profile.user.bio}` : ''
  }`

  return {
    title,
    description,
    alternates: localizedAlternates(`/members/${profile.user.username}`, locale),
    openGraph: { title, description, type: 'profile', url: `/members/${profile.user.username}` },
    twitter: { card: 'summary', title, description },
  }
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}


function StarDistribution({ dist, total, avg }: {
  dist: Record<number, number>
  total: number
  avg: number | null
}) {
  const maxCount = Math.max(...Object.values(dist), 1)

  return (
    <div style={{
      background: '#181818',
      border: '1px solid #242424',
      borderRadius: '10px',
      padding: '20px',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '16px' }}>
        <span style={{ fontSize: '10px', fontWeight: 700, color: '#525050', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
          Ratings
        </span>
        <span style={{ fontSize: '11px', color: '#525050' }}>
          {total} {total === 1 ? 'rating' : 'ratings'}
        </span>
      </div>

      {total === 0 ? (
        <div style={{ fontSize: '12px', color: '#3a3a3a', fontStyle: 'italic', textAlign: 'center', padding: '20px 0' }}>
          No ratings yet
        </div>
      ) : (
        <>
          {/* Bars */}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '5px', height: '64px', marginBottom: '4px' }}>
            {[1, 2, 3, 4, 5].map(star => {
              const count = dist[star] || 0
              const h = (count / maxCount) * 100
              return (
                <div key={star} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                  <div style={{
                    width: '100%',
                    height: `${Math.max(h, 4)}%`,
                    minHeight: '3px',
                    background: count > 0 ? '#c8782a' : '#242424',
                    borderRadius: '3px 3px 0 0',
                  }} />
                </div>
              )
            })}
          </div>
          {/* Star labels */}
          <div style={{ display: 'flex', gap: '5px', marginBottom: '16px' }}>
            {[1, 2, 3, 4, 5].map(s => (
              <div key={s} style={{ flex: 1, textAlign: 'center', fontSize: '10px', color: '#3a3a3a' }}>{s}★</div>
            ))}
          </div>

          {/* Average */}
          {avg !== null && (
            <div style={{ borderTop: '1px solid #242424', paddingTop: '14px', textAlign: 'center' }}>
              <div style={{ fontFamily: 'Georgia, serif', fontSize: '32px', fontWeight: 700, color: '#eee8dc', lineHeight: 1, marginBottom: '6px' }}>
                {avg.toFixed(1)}
              </div>
              <div style={{ display: 'flex', gap: '2px', justifyContent: 'center' }}>
                {[1, 2, 3, 4, 5].map(i => (
                  <svg key={i} width="13" height="13" viewBox="0 0 24 24" fill={i <= Math.round(avg) ? '#c8a040' : '#2a2a2a'}>
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                  </svg>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function SectionGrid({ title, count, children }: { title: string; count?: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '48px' }}>
      <div className="section-header" style={{ marginBottom: '16px' }}>
        <span style={{ fontFamily: 'Georgia, serif', fontSize: '16px', fontWeight: 700, color: '#eee8dc' }}>
          {title}
        </span>
        {count && <span style={{ fontSize: '12px', color: '#525050' }}>{count}</span>}
      </div>
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
        gap: '10px',
      }}>
        {children}
      </div>
    </div>
  )
}

export default async function MemberProfilePage({
  params,
}: {
  params: Promise<{ username: string; locale: string }>
}) {
  const { username, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const [profile, serverClient] = await Promise.all([
    getMemberProfile(username, locale),
    createSupabaseServerClient(),
  ])
  if (!profile) notFound()

  const { data: { user: authUser } } = await serverClient.auth.getUser()
  const isOwn = authUser?.id === profile.user.id

  // Check if the logged-in user follows this profile
  let isFollowing = false
  if (authUser && !isOwn) {
    const { data: followRow } = await serverClient
      .from('user_follows')
      .select('id')
      .eq('follower_id', authUser.id)
      .eq('following_id', profile.user.id)
      .maybeSingle()
    isFollowing = !!followRow
  }

  const { user, logs, reviews, posts, lists, watchlist, liked, favorites, logCount, reviewCount,
          followerCount, followingCount, ratingDist, ratingTotal, avgRating, statsMap, badges, streak } = profile

  const joinedDate = new Date(user.created_at).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', { month: 'long', year: 'numeric' })
  const isEmpty = logs.length === 0 && reviews.length === 0 && lists.length === 0
    && watchlist.length === 0 && liked.length === 0 && posts.length === 0

  return (
    <div>
      {/* Profile header */}
      <div style={{ borderBottom: '1px solid #2e2e2e', background: '#1a1a1a', padding: '40px 0 32px' }}>
        <div className="container">
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '20px' }}>
            <Avatar url={user.avatar_url} username={user.username} size={72} background="#2e2e2e" color="#525050" style={{ fontSize: '28px' }} />


            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px', flexWrap: 'wrap' }}>
                <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '24px', fontWeight: 700, color: '#eee8dc', margin: 0 }}>
                  {user.username}
                </h1>
                {isOwn ? (
                  <Link href="/settings" style={{
                    fontSize: '11px', color: '#8a8278',
                    border: '1px solid #3a3a3a', borderRadius: '3px', padding: '3px 8px',
                  }}>
                    {locale === 'tr' ? 'Profili düzenle' : 'Edit profile'}
                  </Link>
                ) : authUser ? (
                  <>
                    <FollowButton userId={user.id} initialFollowing={isFollowing} />
                    <Link href={`/messages?to=${user.username}`} style={{
                      fontSize: '11px', fontWeight: 700, color: '#b8c9d4',
                      border: '1px solid #405361', borderRadius: '3px', padding: '4px 9px',
                    }}>
                      {locale === 'tr' ? 'Mesaj gönder' : 'Message'}
                    </Link>
                  </>
                ) : (
                  <Link href="/login" style={{
                    fontSize: '12px', fontWeight: 600, color: '#fff',
                    background: '#c8782a', border: 'none', borderRadius: '4px', padding: '5px 14px',
                  }}>
                    {locale === 'tr' ? 'Takip et' : 'Follow'}
                  </Link>
                )}
                <ShareButton
                  path={`/members/${user.username}`}
                  title={`@${user.username} on 90X`}
                  surface="profile"
                />
              </div>
              {user.bio && (
                <p style={{ fontSize: '14px', color: '#a09888', lineHeight: 1.6, margin: '0 0 10px', maxWidth: '500px' }}>
                  {user.bio}
                </p>
              )}
              <div style={{ fontSize: '13px', color: '#8a8278', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <span>{locale === 'tr' ? `${joinedDate} tarihinde katıldı` : `Joined ${joinedDate}`}</span>
                <span style={{ color: '#3a3a3a' }}>·</span>
                <Link href={`/members/${user.username}/followers`} style={{ color: '#8a8278' }}>
                  <span style={{ color: '#ddd8cc', fontWeight: 600 }}>{followerCount.toLocaleString()}</span>
                  {' '}{locale === 'tr' ? 'takipçi' : 'followers'}
                </Link>
                <span style={{ color: '#3a3a3a' }}>·</span>
                <Link href={`/members/${user.username}/following`} style={{ color: '#8a8278' }}>
                  <span style={{ color: '#ddd8cc', fontWeight: 600 }}>{followingCount.toLocaleString()}</span>
                  {' '}{locale === 'tr' ? 'takip' : 'following'}
                </Link>
                <span style={{ color: '#3a3a3a' }}>·</span>
                <span>{logCount.toLocaleString()} {locale === 'tr' ? 'kayıt' : 'logged'}</span>
                {ratingTotal > 0 && (
                  <>
                    <span style={{ color: '#3a3a3a' }}>·</span>
                    <span>{ratingTotal.toLocaleString()} {locale === 'tr' ? 'puanlama' : 'rated'}</span>
                  </>
                )}
              </div>

              {(badges.length > 0 || streak > 0) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                  {streak > 0 && (
                    <span
                      title={`Logged a match ${streak} week${streak === 1 ? '' : 's'} in a row`}
                      style={{
                        fontSize: '12px', fontWeight: 700, color: '#d98c3a',
                        background: 'rgba(200,120,42,0.12)', border: '1px solid rgba(200,120,42,0.3)',
                        borderRadius: '999px', padding: '3px 10px',
                      }}
                    >
                      🔥 {streak} {locale === 'tr' ? 'haftalık seri' : 'week streak'}
                    </span>
                  )}
                  {badges.map(b => (
                    <span
                      key={b.name}
                      title={b.description}
                      style={{
                        fontSize: '12px', color: '#a09888',
                        background: '#222', border: '1px solid #2e2e2e',
                        borderRadius: '999px', padding: '3px 10px',
                      }}
                    >
                      {b.icon} {b.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="container" style={{ padding: '36px 20px' }}>
        {(isOwn || favorites.length > 0) && (
          <FavoriteMatchesSection favorites={favorites} statsMap={statsMap} isOwn={isOwn} locale={locale} />
        )}

        <div className="profile-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 260px', gap: '48px', alignItems: 'start' }}>

          {/* Left: all sections */}
          <div>
            {/* Watchlist */}
            {watchlist.length > 0 && (
              <SectionGrid title={locale === 'tr' ? 'İzleme listesi' : 'Watchlist'} count={`${watchlist.length} ${locale === 'tr' ? 'kayıtlı' : 'saved'}`}>
                {watchlist.filter((item: any) => item.match).map((item: any) => (
                  <MatchPosterCard key={item.match_id} match={item.match} stats={statsMap[item.match_id]} />
                ))}
              </SectionGrid>
            )}

            {/* Liked matches */}
            {liked.length > 0 && (
              <SectionGrid title={locale === 'tr' ? 'Beğenilen maçlar' : 'Liked matches'} count={`${liked.length} ${locale === 'tr' ? 'beğeni' : 'liked'}`}>
                {liked.filter((item: any) => item.match).map((item: any) => (
                  <MatchPosterCard key={item.match_id} match={item.match} stats={statsMap[item.match_id]} />
                ))}
              </SectionGrid>
            )}

            {/* Recently logged */}
            {logs.length > 0 && (
              <SectionGrid title={locale === 'tr' ? 'Son kaydedilenler' : 'Recently logged'} count={`${logCount} ${locale === 'tr' ? 'toplam' : 'total'}`}>
                {logs.filter((log: any) => log.match).map((log: any) => (
                  <MatchPosterCard key={log.match_id} match={log.match} stats={statsMap[log.match_id]} />
                ))}
              </SectionGrid>
            )}

            {/* Recent reviews */}
            {reviews.length > 0 && (
              <div style={{ marginBottom: '48px' }}>
                <div className="section-header" style={{ marginBottom: '16px' }}>
                  <span style={{ fontFamily: 'Georgia, serif', fontSize: '16px', fontWeight: 700, color: '#eee8dc' }}>
                    {locale === 'tr' ? 'Son yorumlar' : 'Recent reviews'}
                  </span>
                  <span style={{ fontSize: '12px', color: '#525050' }}>{reviewCount} {locale === 'tr' ? 'toplam' : 'total'}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {reviews.map((review: any) => {
                    const m = review.match
                    return (
                      <div key={review.id} style={{ padding: '16px 0', borderBottom: '1px solid #222' }}>
                        <div style={{ marginBottom: '6px' }}>
                          <Link href={`/match/${m?.id}`} style={{ fontSize: '13px', fontWeight: 600, color: '#c8946a' }}>
                            {m?.home_team?.name} {m?.status === 'finished' ? `${m.home_score} – ${m.away_score}` : 'vs'} {m?.away_team?.name}
                          </Link>
                          <span style={{ fontSize: '11px', color: '#525050', marginLeft: '10px' }}>
                            {timeAgo(review.created_at)}
                          </span>
                        </div>
                        <p style={{ fontSize: '14px', color: '#b8b4aa', lineHeight: 1.65, margin: 0 }}>
                          {review.body}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Takes (short posts) */}
            {posts.length > 0 && (
              <div style={{ marginBottom: '48px' }}>
                <div className="section-header" style={{ marginBottom: '16px' }}>
                  <span style={{ fontFamily: 'Georgia, serif', fontSize: '16px', fontWeight: 700, color: '#eee8dc' }}>
                    {locale === 'tr' ? 'Gönderiler' : 'Posts'}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {posts.map((post: any) => {
                    const m = post.match
                    return (
                      <div key={post.id} style={{ padding: '16px 0', borderBottom: '1px solid #222' }}>
                        <div style={{ marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          {m && (
                            <Link href={`/match/${m.id}`} style={{ fontSize: '13px', fontWeight: 600, color: '#4fbfbf' }}>
                              ⚽ {m.home_team?.name} {m.status === 'finished' ? `${m.home_score} – ${m.away_score}` : 'vs'} {m.away_team?.name}
                            </Link>
                          )}
                          <span style={{ fontSize: '11px', color: '#525050' }}>
                            {timeAgo(post.created_at)}
                          </span>
                          {post.likes_count > 0 && (
                            <span style={{ fontSize: '11px', color: '#6a665c' }}>♥ {post.likes_count}</span>
                          )}
                        </div>
                        <p style={{ fontSize: '14px', color: '#b8b4aa', lineHeight: 1.65, margin: 0 }}>
                          {post.body}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Public lists */}
            {lists.length > 0 && (
              <div style={{ marginBottom: '48px' }}>
                <div className="section-header" style={{ marginBottom: '16px' }}>
                  <span style={{ fontFamily: 'Georgia, serif', fontSize: '16px', fontWeight: 700, color: '#eee8dc' }}>Lists</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '12px' }}>
                  {lists.map((list: any) => (
                    <Link key={list.id} href={`/lists/${list.id}`} style={{ textDecoration: 'none' }}>
                      <div style={{ background: '#1a1a1a', border: '1px solid #242424', borderRadius: '8px', padding: '14px 16px' }}>
                        <div style={{ fontSize: '14px', fontWeight: 600, color: '#eee8dc', marginBottom: '4px' }}>{list.name}</div>
                        {list.description && (
                          <div style={{
                            fontSize: '12px', color: '#8a8278',
                            overflow: 'hidden', display: '-webkit-box',
                            WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' as const,
                          }}>
                            {list.description}
                          </div>
                        )}
                        <div style={{ fontSize: '11px', color: '#525050', marginTop: '6px' }}>{formatDate(list.created_at)}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {isEmpty && (
              <div style={{ textAlign: 'center', padding: '60px 20px', color: '#525050', fontStyle: 'italic' }}>
                {locale === 'tr' ? `${user.username} henüz maç kaydetmedi.` : `${user.username} hasn't logged any matches yet.`}
              </div>
            )}
          </div>

          {/* Right: rating distribution sidebar */}
          <div className="profile-sidebar" style={{ position: 'sticky', top: '72px' }}>
            <StarDistribution dist={ratingDist} total={ratingTotal} avg={avgRating} />
          </div>

        </div>
      </div>
    </div>
  )
}
