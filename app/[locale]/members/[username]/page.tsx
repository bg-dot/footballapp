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
import EditorialBadge from '@/components/EditorialBadge'
import BlockButton from '@/components/BlockButton'
import MuteButton from '@/components/MuteButton'
import ReportButton from '@/components/ReportButton'
import ShareButton from '@/components/ShareButton'
import { computeBadges, computeStreak, BadgeLog } from '@/lib/badges'
import { getMatchStats } from '@/lib/match-stats'

type MatchStats = { watchers: number; likes: number; avgRating: number | null }

// unstable_cache: the profile is identical for every visitor, so the ~14
// queries behind it are shared across requests for 60s instead of re-run
// per view. cache() around it still dedupes generateMetadata + page render
// within one request. Per-user state (auth, follow check) stays outside.
const getMemberProfile = cache(unstable_cache(async (username: string, locale: 'en' | 'tr' = 'en') => {
  const supabase = createSupabaseAdminClient()

  const { data: user } = await supabase
    .from('users')
    .select('id, username, bio, avatar_url, created_at, is_editorial')
    .eq('username', username)
    .single()

  if (!user) return null

  const matchSelect = `
    match_id,
    match:matches(
      id, home_score, away_score, status, kickoff_at, round,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(year, competition:competitions(name, slug))
    )
  `

  const [
    logsResult, reviewsResult, listsResult,
    logCountResult, reviewCountResult,
    ratingsResult, watchlistResult, likedResult,
    followerCountResult, followingCountResult,
    badgeLogsResult, postsResult,
  ] = await Promise.all([
    supabase.from('user_match_logs')
      .select(`${matchSelect}, watched_at`)
      .eq('user_id', user.id).order('watched_at', { ascending: false }).limit(12),
    supabase.from('comments')
      .select(`id, body, created_at, likes_count,
        match:matches(id, home_score, away_score, kickoff_at, status,
          home_team:teams!matches_home_team_id_fkey(name),
          away_team:teams!matches_away_team_id_fkey(name))`)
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
        match:matches(id, home_score, away_score, status,
          home_team:teams!matches_home_team_id_fkey(name),
          away_team:teams!matches_away_team_id_fkey(name))`)
      .eq('user_id', user.id).is('parent_id', null)
      .order('created_at', { ascending: false }).limit(10),
  ])

  // Batched stats from the three trigger-maintained summary tables
  // (lib/match-stats.ts) — replaces a raw user_match_likes row scan that
  // pulled every like row for the visible matches and counted them in JS
  // (O(matches × likes), unbounded payload for a popular match).
  const allMatchIds = Array.from(new Set([
    ...(logsResult.data ?? []).map((r: any) => r.match_id),
    ...(watchlistResult.data ?? []).map((r: any) => r.match_id),
    ...(likedResult.data ?? []).map((r: any) => r.match_id),
  ]))

  const rawStats = await getMatchStats(allMatchIds)
  const statsMap: Record<string, MatchStats> = {}
  for (const id of allMatchIds) {
    const s = rawStats[id]
    statsMap[id] = {
      watchers: s?.watchers ?? 0,
      likes: s?.likes ?? 0,
      // lib/match-stats returns the DB's 10-point average; this page's cards
      // render the 5-star scale
      avgRating: s?.avgRating != null ? Number(s.avgRating) / 2 : null,
    }
  }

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


function fmt(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`
  return String(n)
}

function MatchCard({ matchId, match: m, sub, stats }: {
  matchId: string
  match: any
  sub?: string
  stats?: MatchStats
}) {
  if (!m) return null
  const isFinished = m.status === 'finished'
  return (
    <Link href={`/match/${m.id}`} style={{ textDecoration: 'none' }}>
      <div style={{
        background: '#1a1a1a',
        border: '1px solid #242424',
        borderRadius: '8px',
        padding: '14px 16px',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
      }}>
        <div style={{ fontSize: '11px', color: '#525050' }}>
          {m.season?.competition?.name} · {formatDate(m.kickoff_at)}
        </div>
        <div style={{ fontSize: '13px', fontWeight: 600, color: '#ddd8cc', flex: 1, lineHeight: 1.4 }}>
          {m.home_team?.name} {isFinished ? `${m.home_score} – ${m.away_score}` : 'vs'} {m.away_team?.name}
        </div>
        {sub && (
          <div style={{ fontSize: '11px', color: '#525050' }}>{sub}</div>
        )}
        {stats && (stats.watchers > 0 || stats.likes > 0 || stats.avgRating !== null) && (
          <div style={{
            display: 'flex',
            gap: '12px',
            marginTop: '8px',
            paddingTop: '8px',
            borderTop: '1px solid #222',
            fontSize: '11px',
            color: '#525050',
          }}>
            {stats.watchers > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                {fmt(stats.watchers)}
              </span>
            )}
            {stats.likes > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#c86070' }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                {fmt(stats.likes)}
              </span>
            )}
            {stats.avgRating !== null && (
              <span style={{ display: 'flex', alignItems: 'center', gap: '3px', color: '#c8a040' }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                {stats.avgRating.toFixed(1)}
              </span>
            )}
          </div>
        )}
      </div>
    </Link>
  )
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
        gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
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

  // Check if the logged-in user follows / has blocked / has muted this profile
  let isFollowing = false
  let isBlocked = false
  let isMuted = false
  if (authUser && !isOwn) {
    const [followRow, blockRow, muteRow] = await Promise.all([
      serverClient.from('user_follows').select('id')
        .eq('follower_id', authUser.id).eq('following_id', profile.user.id).maybeSingle(),
      serverClient.from('blocked_users').select('id')
        .eq('blocker_id', authUser.id).eq('blocked_id', profile.user.id).maybeSingle(),
      serverClient.from('muted_users').select('id')
        .eq('muter_id', authUser.id).eq('muted_id', profile.user.id).maybeSingle(),
    ])
    isFollowing = !!followRow.data
    isBlocked = !!blockRow.data
    isMuted = !!muteRow.data
  }

  const { user, logs, reviews, posts, lists, watchlist, liked, logCount, reviewCount,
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
            <div style={{
              width: '72px', height: '72px', borderRadius: '50%',
              background: '#2e2e2e', display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: '28px', color: '#525050',
              flexShrink: 0, overflow: 'hidden',
            }}>
              {user.avatar_url
                ? <img src={user.avatar_url} alt={user.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : user.username[0].toUpperCase()
              }
            </div>

            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px', flexWrap: 'wrap' }}>
                <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '24px', fontWeight: 700, color: '#eee8dc', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {user.username}
                  {user.is_editorial && <EditorialBadge />}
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
                    <MuteButton
                      userId={user.id}
                      initialMuted={isMuted}
                      t={{
                        mute: locale === 'tr' ? 'Sessize al' : 'Mute',
                        unmute: locale === 'tr' ? 'Sessizden çıkar' : 'Unmute',
                      }}
                    />
                    <BlockButton
                      userId={user.id}
                      initialBlocked={isBlocked}
                      t={{
                        block: locale === 'tr' ? 'Engelle' : 'Block',
                        unblock: locale === 'tr' ? 'Engeli kaldır' : 'Unblock',
                      }}
                    />
                    <ReportButton
                      targetType="user"
                      targetId={user.id}
                      t={{
                        report: locale === 'tr' ? 'Rapor et' : 'Report',
                        reportTitle: locale === 'tr' ? 'Bu kullanıcıyı rapor et' : 'Report this user',
                        reportReasonSpam: locale === 'tr' ? 'Spam' : 'Spam',
                        reportReasonHarassment: locale === 'tr' ? 'Taciz veya kötüye kullanım' : 'Harassment or abuse',
                        reportReasonInappropriate: locale === 'tr' ? 'Uygunsuz içerik' : 'Inappropriate content',
                        reportReasonOther: locale === 'tr' ? 'Diğer' : 'Other',
                        reportDetailPlaceholder: locale === 'tr' ? 'Daha fazla ayrıntı ekle (opsiyonel)' : 'Add more detail (optional)',
                        reportSubmit: locale === 'tr' ? 'Raporu gönder' : 'Submit report',
                        reportSubmitting: locale === 'tr' ? 'Gönderiliyor…' : 'Submitting…',
                        reportSubmitted: locale === 'tr' ? 'Rapor edildi. Bildirdiğin için teşekkürler.' : 'Reported. Thanks for flagging this.',
                        reportError: locale === 'tr' ? 'Rapor gönderilemedi. Lütfen tekrar dene.' : 'Could not submit the report. Please try again.',
                        reportCancel: locale === 'tr' ? 'Vazgeç' : 'Cancel',
                      }}
                    />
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
        <div className="profile-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 260px', gap: '48px', alignItems: 'start' }}>

          {/* Left: all sections */}
          <div>
            {/* Watchlist */}
            {watchlist.length > 0 && (
              <SectionGrid title={locale === 'tr' ? 'İzleme listesi' : 'Watchlist'} count={`${watchlist.length} ${locale === 'tr' ? 'kayıtlı' : 'saved'}`}>
                {watchlist.map((item: any) => (
                  <MatchCard
                    key={item.match_id}
                    matchId={item.match_id}
                    match={item.match}
                    sub={item.match?.status === 'scheduled' ? 'Upcoming' : item.match?.status === 'finished' ? 'Finished' : undefined}
                    stats={statsMap[item.match_id]}
                  />
                ))}
              </SectionGrid>
            )}

            {/* Liked matches */}
            {liked.length > 0 && (
              <SectionGrid title={locale === 'tr' ? 'Beğenilen maçlar' : 'Liked matches'} count={`${liked.length} ${locale === 'tr' ? 'beğeni' : 'liked'}`}>
                {liked.map((item: any) => (
                  <MatchCard
                    key={item.match_id}
                    matchId={item.match_id}
                    match={item.match}
                    sub={`Liked ${timeAgo(item.created_at)}`}
                    stats={statsMap[item.match_id]}
                  />
                ))}
              </SectionGrid>
            )}

            {/* Recently logged */}
            {logs.length > 0 && (
              <SectionGrid title={locale === 'tr' ? 'Son kaydedilenler' : 'Recently logged'} count={`${logCount} ${locale === 'tr' ? 'toplam' : 'total'}`}>
                {logs.map((log: any) => (
                  <MatchCard
                    key={log.match_id}
                    matchId={log.match_id}
                    match={log.match}
                    sub={`Logged ${timeAgo(log.watched_at)}`}
                    stats={statsMap[log.match_id]}
                  />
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
