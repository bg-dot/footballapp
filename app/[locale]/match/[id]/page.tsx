import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from '@/components/LocaleLink'
import { notFound } from 'next/navigation'
import MatchActions, { SidebarLogButton } from '@/components/MatchActions'
import MatchTabs, { type MatchTab } from '@/components/MatchTabs'
import MatchLineups, { type LineupsData } from '@/components/MatchLineups'
import MatchTimeline, { type IncidentsData } from '@/components/MatchTimeline'
import MatchStats, { parseStats } from '@/components/MatchStats'
import { matchBlurb } from '@/lib/match-blurb'
import { hasLocale, defaultLocale, type Locale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { t as interpolate } from '@/lib/i18n/interpolate'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { getHeroPhoto } from '@/lib/hero-photo'
import JsonLd from '@/components/JsonLd'
import ShareButton from '@/components/ShareButton'
import SplitBar from '@/components/SplitBar'
import MatchHeroVideo from '@/components/MatchHeroVideo'
import MatchPosterCard from '@/components/MatchPosterCard'
import { getMatchStats } from '@/lib/match-stats'
import { getFriendsActivity, type FriendActivity } from '@/lib/friends-activity'
import { sportsEventLd, breadcrumbLd } from '@/lib/seo'
import { toPercents } from '@/lib/percent'

// cache() dedupes the query between generateMetadata and the page render —
// one DB round-trip per request, not two. Joins select only the columns the
// page/SEO/blurb actually read (teams(*) was pulling every provider column).
const getMatch = cache(async (id: string) => {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('matches')
    .select(`
      *,
      home_team:teams!matches_home_team_id_fkey(id, name, logo_url),
      away_team:teams!matches_away_team_id_fkey(id, name, logo_url),
      season:seasons(year, competition:competitions(name, slug)),
      live_state:live_match_state(home_score, away_score, minute)
    `)
    .eq('id', id)
    .single()

  if (error || !data) return null
  return data as any
})

export async function generateMetadata(
  { params }: { params: Promise<{ id: string; locale: string }> }
): Promise<Metadata> {
  const { id, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const match = await getMatch(id)
  if (!match) return {}
  const dict = await getDictionary(locale)

  const home = match.home_team?.name ?? 'Home'
  const away = match.away_team?.name ?? 'Away'
  const competition = match.season?.competition?.name
  const finished = match.status === 'finished' && match.home_score !== null

  const score = finished ? ` ${match.home_score}–${match.away_score} ` : ' vs '
  const date = match.kickoff_at
    ? new Date(match.kickoff_at).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
      })
    : ''
  const title = `${home}${score}${away}${competition ? ` — ${competition}` : ''}${date ? `, ${date}` : ''}`
  const description = matchBlurb(match, undefined, null, locale)

  return {
    title,
    description,
    alternates: localizedAlternates(`/match/${id}`, locale),
    openGraph: { title, description, type: 'article', url: locale === 'tr' ? `/tr/match/${id}` : `/match/${id}` },
    twitter: { card: 'summary_large_image', title, description },
  }
}

async function getRatingSummary(matchId: string) {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('match_rating_summary')
    .select('avg_rating, total_ratings')
    .eq('match_id', matchId)
    .single()
  return data as any
}

async function getComments(matchId: string) {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('comments')
    .select(`
      id, body, created_at, likes_count, parent_id,
      user:users(id, username, avatar_url)
    `)
    .eq('match_id', matchId)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(20)
  const comments = (data as any[]) || []
  if (comments.length === 0) return comments

  // Attach replies to their parents (oldest first, like a thread)
  const { data: replies } = await supabase
    .from('comments')
    .select(`
      id, body, created_at, likes_count, parent_id,
      user:users(id, username, avatar_url)
    `)
    .in('parent_id', comments.map(c => c.id))
    .order('created_at', { ascending: true })
  const byParent: Record<string, any[]> = {}
  for (const r of replies ?? []) {
    (byParent[r.parent_id] ??= []).push(r)
  }

  // Letterboxd pairs every review with its author's stars — attach each
  // author's rating for this match (top-level AND replies, both render
  // through the same CommentHeader). Owned here so every caller of
  // getComments gets the complete comment shape.
  const authorIds = [...new Set([
    ...comments.map(c => c.user?.id),
    ...(replies ?? []).map((r: any) => r.user?.id),
  ].filter(Boolean))]
  const authorRatings: Record<string, number> = {}
  if (authorIds.length > 0) {
    const { data: ratings } = await supabase
      .from('user_match_ratings')
      .select('user_id, rating')
      .eq('match_id', matchId)
      .in('user_id', authorIds)
    for (const r of ratings ?? []) authorRatings[r.user_id] = r.rating
  }
  const withStars = (c: any) => ({
    ...c,
    authorRating: c.user?.id != null ? authorRatings[c.user.id] ?? null : null,
  })

  return comments.map(c => ({
    ...withStars(c),
    replies: (byParent[c.id] ?? []).map(withStars),
  }))
}

// The whole user-independent data block, cached across requests for 60s —
// identical for every visitor, so the archive's hottest page stops paying
// ~7 Supabase round trips per view. Per-user state (getUserInteraction)
// stays uncached; posted comments appear instantly regardless via
// MatchActions' optimistic local state.
const getMatchPublicData = unstable_cache(
  async (matchId: string, seasonId: string | null, kickoffAt: string | null) => {
    const supabase = createSupabaseAdminClient()
    const [ratingData, comments, watchCount, likeCount, ratingDist, prediction, bsdData, relatedRes] = await Promise.all([
      getRatingSummary(matchId),
      getComments(matchId),
      getWatchCount(matchId),
      getLikeCount(matchId),
      getRatingDistribution(matchId),
      getPrediction(matchId),
      getBsdMatchData(matchId),
      // Related matches: same competition season, nearest finished fixtures —
      // poster row replacing the old bare "More from this competition" link
      seasonId
        ? (() => {
            // .lte only when the anchor kickoff is known — a wall-clock
            // fallback inside the cached body would freeze an arbitrary
            // "now" into the 60s cache entry
            let q = supabase
              .from('matches')
              .select(`id, home_score, away_score, kickoff_at, status,
                home_team:teams!matches_home_team_id_fkey(name),
                away_team:teams!matches_away_team_id_fkey(name),
                season:seasons(competition:competitions(name, slug))`)
              .eq('season_id', seasonId)
              .eq('status', 'finished')
              .neq('id', matchId)
              .order('kickoff_at', { ascending: false })
              .limit(4)
            if (kickoffAt) q = q.lte('kickoff_at', kickoffAt)
            return q
          })()
        : Promise.resolve({ data: [] as any[] }),
    ])

    const related = ((relatedRes.data ?? []) as any[])
    const relatedStats = related.length > 0 ? await getMatchStats(related.map(m => m.id)) : {}

    return { ratingData, comments, watchCount, likeCount, ratingDist, prediction, bsdData, related, relatedStats }
  },
  ['match-public-data'],
  { revalidate: 60 }
)

async function getPrediction(matchId: string) {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('match_predictions')
    .select('home_win_prob, draw_prob, away_win_prob, model_accuracy, likely_home_score, likely_away_score, score_prob')
    .eq('match_id', matchId)
    .single()
  return data as {
    home_win_prob: number; draw_prob: number; away_win_prob: number; model_accuracy: number
    likely_home_score?: number | null; likely_away_score?: number | null; score_prob?: number | null
  } | null
}

async function getBsdMatchData(matchId: string) {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('bsd_match_data')
    .select('lineups, incidents, stats')
    .eq('match_id', matchId)
    .maybeSingle()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return data as { lineups: any; incidents: any; stats: any } | null
}

async function getWatchCount(matchId: string) {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('match_watch_summary')
    .select('total_watchers')
    .eq('match_id', matchId)
    .single()
  return data?.total_watchers || 0
}

async function getLikeCount(matchId: string) {
  // Trigger-maintained summary (migrate-likes-summary.sql) — constant cost
  // instead of counting like rows.
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('match_like_summary')
    .select('total_likes')
    .eq('match_id', matchId)
    .maybeSingle()
  return data?.total_likes || 0
}

async function getRatingDistribution(matchId: string) {
  const supabase = createSupabaseAdminClient()
  const dist: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }

  // Pre-aggregated view (scripts/migrate-hardening.sql) — constant cost no
  // matter how many ratings a match has
  const { data, error } = await supabase
    .from('match_rating_distribution')
    .select('stars, total')
    .eq('match_id', matchId)

  if (!error) {
    for (const row of data ?? []) {
      if (row.stars >= 1 && row.stars <= 5) dist[row.stars] = row.total
    }
    return dist
  }

  // Fallback for databases where the migration hasn't been run yet
  const { data: rows } = await supabase
    .from('user_match_ratings')
    .select('rating')
    .eq('match_id', matchId)
  for (const r of rows ?? []) {
    const star = Math.round(r.rating / 2)
    if (star >= 1 && star <= 5) dist[star]++
  }
  return dist
}


const NO_INTERACTION = {
  user: null, rating: null, logged: false, watchlisted: false, liked: false,
  attended: false, attendedWith: null, username: null, likedCommentIds: [] as string[],
  friendsActivity: [] as FriendActivity[],
}

async function getUserInteraction(matchId: string) {
  try {
    const supabase = await createSupabaseServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NO_INTERACTION

    const [ratingResult, logResult, watchlistResult, likeResult, userResult, likedCommentsResult, friendsActivity] = await Promise.all([
      supabase.from('user_match_ratings').select('rating').eq('user_id', user.id).eq('match_id', matchId).maybeSingle(),
      // one row carries logged-state + the attendance columns (migrate-90x /
      // migrate-attended-with are long since applied — was two queries)
      supabase.from('user_match_logs').select('id, attended, attended_with, attended_with_user_id').eq('user_id', user.id).eq('match_id', matchId).maybeSingle(),
      supabase.from('user_match_watchlist').select('id').eq('user_id', user.id).eq('match_id', matchId).maybeSingle(),
      supabase.from('user_match_likes').select('id').eq('user_id', user.id).eq('match_id', matchId).maybeSingle(),
      supabase.from('users').select('username').eq('id', user.id).single(),
      // folded in here (needs only user.id + matchId) instead of a separate
      // sequential round trip after the main Promise.all
      supabase.from('comment_likes').select('comment_id, comment:comments!inner(match_id)').eq('user_id', user.id).eq('comment.match_id', matchId),
      // Letterboxd's signature social-proof block — shared merge rules live
      // in lib/friends-activity.ts; per-user by construction, never cached
      getFriendsActivity(supabase, matchId, user.id),
    ])

    return {
      user,
      rating: ratingResult.data?.rating ?? null,
      logged: !!logResult.data,
      watchlisted: !!watchlistResult.data,
      liked: !!likeResult.data,
      attended: !!logResult.data?.attended,
      attendedWith: logResult.data?.attended_with
        ? { name: logResult.data.attended_with as string, isUser: !!logResult.data.attended_with_user_id }
        : null,
      username: userResult.data?.username ?? null,
      likedCommentIds: ((likedCommentsResult.data ?? []) as any[]).map(r => r.comment_id as string),
      friendsActivity,
    }
  } catch {
    return NO_INTERACTION
  }
}


function StarDisplay({ rating, size = 16 }: { rating: number, size?: number }) {
  return (
    <span style={{ display: 'inline-flex', gap: '2px' }}>
      {[1, 2, 3, 4, 5].map(i => (
        <span key={i} style={{
          fontSize: `${size}px`,
          color: i <= Math.round(rating / 2) ? '#c8a040' : '#333',
          lineHeight: 1,
        }}>★</span>
      ))}
    </span>
  )
}

function formatDate(dateStr: string, locale: Locale = 'en') {
  return new Date(dateStr).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  })
}

// Largest-remainder rounding: guarantees h + d + a === 100
export default async function MatchPage({ params }: { params: Promise<{ id: string; locale: string }> }) {
  const { id, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const match = await getMatch(id)
  if (!match) notFound()

  const [{ ratingData, comments, watchCount, likeCount, ratingDist, prediction, bsdData, related, relatedStats }, userInteraction] = await Promise.all([
    getMatchPublicData(match.id, match.season_id ?? null, match.kickoff_at ?? null),
    getUserInteraction(match.id),
  ])
  const likedCommentIds = userInteraction.likedCommentIds

  // Friends social-proof strip: count + average of followed users' ratings
  // (ratings stored 1-10, displayed on the 5-star scale)
  const friends = userInteraction.friendsActivity
  const friendsRated = friends.filter(f => f.rating !== null)
  const friendsAvg = friendsRated.length > 0
    ? friendsRated.reduce((s, f) => s + (f.rating ?? 0), 0) / friendsRated.length / 2
    : null

  const isLive = match.status === 'live' || match.status === 'halftime'
  const isFinished = match.status === 'finished'
  const isScheduled = match.status === 'scheduled'
  const kickoff = new Date(match.kickoff_at)

  const liveState = match.live_state?.[0]
  const homeScore = isLive ? (liveState?.home_score ?? match.home_score) : match.home_score
  const awayScore = isLive ? (liveState?.away_score ?? match.away_score) : match.away_score
  const minute = liveState?.minute

  const isLoggedIn = !!userInteraction.user
  const heroPhoto = getHeroPhoto(match)

  const lineupsData = (bsdData?.lineups && !bsdData.lineups.error ? bsdData.lineups : null) as LineupsData | null
  const incidentsData = (bsdData?.incidents && !bsdData.incidents.error ? bsdData.incidents : null) as IncidentsData | null
  const statRows = parseStats(bsdData?.stats)

  return (
    <div>
      <JsonLd data={sportsEventLd(match)} />
      <JsonLd data={breadcrumbLd([
        { name: 'Home', path: '/' },
        { name: 'Matches', path: '/matches' },
        { name: `${match.home_team?.name ?? 'Home'} vs ${match.away_team?.name ?? 'Away'}`, path: `/match/${match.id}` },
      ])} />
      {/* Visually-hidden but real <h1> — the visible scoreboard below
          conveys the same info without a heading tag; this gives crawlers
          and screen readers an explicit page title without changing the
          hero's design. */}
      <h1 style={{
        position: 'absolute', width: '1px', height: '1px', padding: 0,
        margin: '-1px', overflow: 'hidden', clip: 'rect(0,0,0,0)',
        whiteSpace: 'nowrap', border: 0,
      }}>
        {match.home_team?.name ?? 'Home'}
        {isFinished ? ` ${homeScore}–${awayScore} ` : ' vs '}
        {match.away_team?.name ?? 'Away'}
      </h1>
      {/* ── Stadium Hero ── */}
      <div style={{ position: 'relative', marginTop: '-52px', overflow: 'hidden', borderBottom: '1px solid #111' }}>
        {/* Stadium photo — next/image: optimized format + this is the page's
            LCP element, so it's preloaded instead of buried in a CSS
            background (which the browser can't discover as early). Swapped
            for a click-to-play highlight video when one's been matched to
            this fixture (scripts/sync-highlights.js) and the match has
            finished — never autoplays. */}
        {isFinished && match.youtube_video_id ? (
          <MatchHeroVideo
            videoId={match.youtube_video_id}
            label={`${match.home_team?.name ?? 'Home'} vs ${match.away_team?.name ?? 'Away'}`}
          />
        ) : (
          <Image
            src={heroPhoto}
            alt=""
            fill
            priority
            sizes="100vw"
            style={{ objectFit: 'cover', objectPosition: 'center 35%' }}
          />
        )}
        {/* Dark gradient overlay */}
        <div style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(to bottom, rgba(15,15,15,0.65) 0%, rgba(15,15,15,0.78) 45%, rgba(20,20,20,0.95) 80%, #1a1a1a 100%)',
        }} />

        <div className="container" style={{ position: 'relative', zIndex: 1, padding: '84px 20px 52px' }}>

          {/* Breadcrumb */}
          <div style={{ fontSize: '12px', color: '#6a6460', marginBottom: '24px', display: 'flex', gap: '6px', alignItems: 'center' }}>
            <Link href="/" style={{ color: '#6a6460' }}>{dict.match.breadcrumbHome}</Link>
            <span>›</span>
            <Link href="/matches" style={{ color: '#6a6460' }}>{dict.match.breadcrumbMatches}</Link>
            <span>›</span>
            <Link href="/leagues" style={{ color: '#6a6460' }}>
              {match.season?.competition?.name}
            </Link>
          </div>

          {/* Competition · date · round */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '32px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', color: '#a09888' }}>{match.season?.competition?.name}</span>
            <span style={{ color: '#3a3a3a' }}>·</span>
            <span style={{ fontSize: '13px', color: '#a09888' }}>
              {isScheduled
                ? kickoff.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
                : formatDate(match.kickoff_at, locale)}
            </span>
            {match.round && (
              <>
                <span style={{ color: '#3a3a3a' }}>·</span>
                <span style={{ fontSize: '13px', color: '#a09888' }}>{match.round}</span>
              </>
            )}
            {isLive && (
              <>
                <span style={{ color: '#3a3a3a' }}>·</span>
                <span className="tag-red">
                  <span className="live-dot" />
                  {match.status === 'halftime' ? dict.match.status.halfTime : `${minute ?? 0}'`}
                </span>
              </>
            )}
          </div>

          {/* Score block */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'center',
            gap: '24px',
            maxWidth: '640px',
          }}>
            {/* Home team */}
            <div style={{ textAlign: 'right' }}>
              {match.home_team?.logo_url && (
                <Image
                  src={match.home_team.logo_url}
                  alt={match.home_team.name}
                  width={44}
                  height={44}
                  style={{ height: '44px', width: '44px', objectFit: 'contain', marginBottom: '10px', display: 'block', marginLeft: 'auto' }}
                />
              )}
              <div style={{
                fontFamily: 'Georgia, serif',
                fontSize: 'clamp(18px, 3vw, 28px)',
                fontWeight: 700,
                color: '#f2ede6',
                lineHeight: 1.2,
                textShadow: '0 2px 10px rgba(0,0,0,0.9)',
              }}>
                {match.home_team?.name}
              </div>
              {match.venue && (
                <div style={{ fontSize: '12px', color: '#5a5450', marginTop: '5px' }}>
                  {match.venue}
                </div>
              )}
            </div>

            {/* Score */}
            <div style={{ textAlign: 'center', minWidth: '110px' }}>
              {(isFinished || isLive) && homeScore !== null ? (
                <>
                  <div style={{
                    fontFamily: 'Georgia, serif',
                    fontSize: 'clamp(38px, 6vw, 60px)',
                    fontWeight: 700,
                    color: isLive ? '#d06858' : '#f2ede6',
                    letterSpacing: '0.04em',
                    lineHeight: 1,
                    textShadow: '0 2px 16px rgba(0,0,0,0.95)',
                  }}>
                    {homeScore} – {awayScore}
                  </div>
                  <div style={{ fontSize: '11px', color: '#6a6460', marginTop: '10px', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                    {isFinished ? dict.match.status.fullTime : match.status === 'halftime' ? dict.match.status.halfTime : dict.match.status.live}
                  </div>
                </>
              ) : (
                <div>
                  <div style={{ fontFamily: 'Georgia, serif', fontSize: '30px', fontWeight: 700, color: '#5a5450', textShadow: '0 2px 8px rgba(0,0,0,0.8)' }}>
                    vs
                  </div>
                  <div style={{ fontSize: '14px', color: '#c8782a', marginTop: '8px', fontWeight: 600 }}>
                    {kickoff.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              )}
            </div>

            {/* Away team */}
            <div>
              {match.away_team?.logo_url && (
                <Image
                  src={match.away_team.logo_url}
                  alt={match.away_team.name}
                  width={44}
                  height={44}
                  style={{ height: '44px', width: '44px', objectFit: 'contain', marginBottom: '10px', display: 'block' }}
                />
              )}
              <div style={{
                fontFamily: 'Georgia, serif',
                fontSize: 'clamp(18px, 3vw, 28px)',
                fontWeight: 700,
                color: '#f2ede6',
                lineHeight: 1.2,
                textShadow: '0 2px 10px rgba(0,0,0,0.9)',
              }}>
                {match.away_team?.name}
              </div>
            </div>
          </div>

          {/* Auto-generated one-line summary */}
          <div style={{
            marginTop: '22px',
            textAlign: 'center',
            fontSize: '14px',
            fontStyle: 'italic',
            color: '#a09888',
            textShadow: '0 1px 6px rgba(0,0,0,0.8)',
          }}>
            {matchBlurb(match, prediction, incidentsData?.incidents ?? null, locale)}
          </div>

          <div style={{ marginTop: '16px', textAlign: 'center' }}>
            <ShareButton
              path={`/match/${match.id}`}
              title={`${match.home_team?.name ?? 'Home'} vs ${match.away_team?.name ?? 'Away'} on 90X`}
              surface="match"
            />
          </div>

        </div>
      </div>

      {/* ── Main content ── */}
      <div className="container" style={{ padding: '36px 20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: '48px' }}>

          {/* Left — tabbed: community / stats / lineups / timeline */}
          <div>
          {(() => {
          const communityContent = (
          <>
            {/* Community stats */}
            <div style={{ marginBottom: '32px' }}>
              <div className="section-header" style={{ marginBottom: '16px' }}>
                <span style={{ fontFamily: 'Georgia, serif', fontSize: '14px', fontWeight: 700, color: '#eee8dc' }}>
                  Community
                </span>
              </div>

              {/* Stat pills */}
              <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
                {[
                  { icon: (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  ), value: watchCount, label: 'watched', color: '#8a8278' },
                  { icon: (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                  ), value: likeCount, label: 'liked', color: '#c86070' },
                  { icon: (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  ), value: ratingData?.total_ratings ?? 0, label: 'rated', color: '#c8a040' },
                ].map(({ icon, value, label, color }) => (
                  <div key={label} style={{
                    display: 'flex', alignItems: 'center', gap: '6px',
                    background: '#1a1a1a', border: '1px solid #242424',
                    borderRadius: '20px', padding: '5px 12px',
                    fontSize: '13px', fontWeight: 600, color,
                  }}>
                    {icon}
                    <span>{value.toLocaleString()}</span>
                    <span style={{ fontSize: '11px', color: '#525050', fontWeight: 400 }}>{label}</span>
                  </div>
                ))}
              </div>

              {/* Watched by people you follow — Letterboxd's social-proof block */}
              {friends.length > 0 && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap',
                  background: '#181818', border: '1px solid #242424',
                  borderRadius: '10px', padding: '12px 16px', marginBottom: '14px',
                }}>
                  <div style={{ display: 'flex' }}>
                    {friends.slice(0, 6).map((f, i) => (
                      <Link key={f.username} href={`/members/${f.username}`} title={f.username}
                        style={{ marginLeft: i === 0 ? 0 : '-8px', zIndex: 6 - i, position: 'relative' }}>
                        {f.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={f.avatar_url} alt={f.username} style={{
                            width: 28, height: 28, borderRadius: '50%', objectFit: 'cover',
                            border: '2px solid #181818', display: 'block',
                          }} />
                        ) : (
                          <span style={{
                            width: 28, height: 28, borderRadius: '50%', background: '#2e2e2e',
                            border: '2px solid #181818', display: 'flex', alignItems: 'center',
                            justifyContent: 'center', fontSize: '11px', fontWeight: 700, color: '#8a8278',
                          }}>{f.username[0]?.toUpperCase()}</span>
                        )}
                      </Link>
                    ))}
                  </div>
                  <div style={{ fontSize: '13px', color: '#ddd8cc' }}>
                    <strong>{friends.length}</strong> {friends.length === 1 ? 'person' : 'people'} you follow {friends.length === 1 ? 'has' : 'have'} seen this
                    {friendsAvg !== null && (
                      <span style={{ color: '#c8a040', marginLeft: '8px' }}>★ {friendsAvg.toFixed(1)} avg</span>
                    )}
                  </div>
                </div>
              )}

              {/* Rating distribution + avg */}
              {ratingData ? (
                <div style={{
                  background: '#181818', border: '1px solid #242424',
                  borderRadius: '10px', padding: '18px 20px',
                  display: 'flex', alignItems: 'flex-end', gap: '20px',
                }}>
                  {/* Bars */}
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '10px', color: '#525050', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '10px' }}>
                      Ratings
                    </div>
                    {(() => {
                      const maxCount = Math.max(...Object.values(ratingDist), 1)
                      return (
                        <>
                          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '5px', height: '56px' }}>
                            {[1, 2, 3, 4, 5].map(star => {
                              const count = ratingDist[star] || 0
                              const h = maxCount > 0 ? (count / maxCount) * 100 : 0
                              return (
                                <div key={star} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', height: '100%', justifyContent: 'flex-end' }}>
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
                          <div style={{ display: 'flex', gap: '5px', marginTop: '4px' }}>
                            {[1, 2, 3, 4, 5].map(s => (
                              <div key={s} style={{ flex: 1, textAlign: 'center', fontSize: '10px', color: '#3a3a3a' }}>{s}★</div>
                            ))}
                          </div>
                        </>
                      )
                    })()}
                  </div>

                  {/* Avg score */}
                  <div style={{ flexShrink: 0, textAlign: 'center', paddingBottom: '18px' }}>
                    <div style={{
                      fontFamily: 'Georgia, serif', fontSize: '38px', fontWeight: 700,
                      color: '#eee8dc', lineHeight: 1, marginBottom: '6px',
                    }}>
                      {(Number(ratingData.avg_rating) / 2).toFixed(1)}
                    </div>
                    <StarDisplay rating={ratingData.avg_rating} size={14} />
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>
                  No ratings yet — be the first to rate this match.
                </div>
              )}
            </div>


            {/* Reviews header */}
            <div className="section-header">
              <span style={{ fontFamily: 'Georgia, serif', fontSize: '14px', fontWeight: 700, color: '#eee8dc' }}>
                Reviews & comments
              </span>
              <span style={{ fontSize: '12px', color: '#525050' }}>
                {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
              </span>
            </div>

            <MatchActions
              matchId={match.id}
              isLoggedIn={isLoggedIn}
              username={userInteraction.username}
              initialRating={userInteraction.rating}
              initialLogged={userInteraction.logged}
              initialWatchlisted={userInteraction.watchlisted}
              initialLiked={userInteraction.liked}
              initialAttended={userInteraction.attended}
              initialAttendedWith={userInteraction.attendedWith}
              initialComments={comments}
              initialLikedCommentIds={likedCommentIds}
              ticket={userInteraction.username ? {
                matchId: match.id,
                home: match.home_team?.name ?? 'Home',
                away: match.away_team?.name ?? 'Away',
                homeLogo: match.home_team?.logo_url ?? null,
                awayLogo: match.away_team?.logo_url ?? null,
                kickoffAt: match.kickoff_at,
                venue: match.venue ?? null,
                competition: match.season?.competition?.name ?? null,
                photoUrl: heroPhoto,
                username: userInteraction.username,
              } : null}
              t={dict.match.actions}
            />
          </>
          )

          const tabs: MatchTab[] = [
            { key: 'community', label: dict.match.tabs.community, content: communityContent },
          ]
          if (statRows.length > 0) {
            tabs.push({
              key: 'stats',
              label: dict.match.tabs.stats,
              content: (
                <MatchStats
                  rows={statRows}
                  homeName={match.home_team?.name ?? 'Home'}
                  awayName={match.away_team?.name ?? 'Away'}
                  locale={locale}
                />
              ),
            })
          }
          if (lineupsData && lineupsData.lineup_status !== 'unavailable') {
            tabs.push({
              key: 'lineups',
              label: dict.match.tabs.lineups,
              content: <MatchLineups data={lineupsData} incidents={incidentsData?.incidents} />,
            })
          }
          if (incidentsData?.incidents?.length) {
            tabs.push({ key: 'timeline', label: dict.match.tabs.timeline, content: <MatchTimeline data={incidentsData} /> })
          }

          return tabs.length > 1 ? <MatchTabs tabs={tabs} /> : communityContent
          })()}
          </div>

          {/* Sidebar */}
          <div style={{ borderLeft: '1px solid #2e2e2e', paddingLeft: '28px' }}>

            {/* AI Prediction */}
            <div style={{ marginBottom: '28px' }}>
              <div className="section-header">
                <span style={{ fontFamily: 'Georgia, serif', fontSize: '14px', fontWeight: 700, color: '#eee8dc' }}>
                  AI Prediction
                </span>
                {prediction && (
                  <span style={{ fontSize: '11px', color: '#525050' }}>
                    {Math.round((prediction.model_accuracy ?? 0) * 100)}% model acc.
                  </span>
                )}
              </div>

              {prediction ? (() => {
                const [h, d, a] = toPercents(prediction.home_win_prob, prediction.draw_prob, prediction.away_win_prob)
                return (
                  <>
                    <div style={{ marginBottom: '8px' }}>
                      <SplitBar height={6} gap={2} radius={3} segments={[
                        { value: h, color: 'var(--orange)' },
                        { value: d, color: '#444' },
                        { value: a, color: '#4a7abf' },
                      ]} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', textAlign: 'center', gap: '4px' }}>
                      {[
                        { label: match.home_team?.name ?? 'Home', pct: h, color: 'var(--orange)' },
                        { label: 'Draw', pct: d, color: '#888' },
                        { label: match.away_team?.name ?? 'Away', pct: a, color: '#4a7abf' },
                      ].map(({ label, pct, color }) => (
                        <div key={label}>
                          <div style={{ fontFamily: 'Georgia, serif', fontSize: '18px', fontWeight: 700, color, lineHeight: 1 }}>
                            {pct}%
                          </div>
                          <div style={{ fontSize: '10px', color: '#525050', marginTop: '3px', lineHeight: 1.3 }}>
                            {label}
                          </div>
                        </div>
                      ))}
                    </div>
                    {prediction.likely_home_score != null && prediction.likely_away_score != null && (
                      <div style={{
                        marginTop: '12px',
                        paddingTop: '10px',
                        borderTop: '1px solid #242424',
                        textAlign: 'center',
                      }}>
                        <div style={{ fontSize: '10px', color: '#5a5858', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700, marginBottom: '4px' }}>
                          Most likely score
                        </div>
                        <span style={{ fontFamily: 'Georgia, serif', fontSize: '20px', fontWeight: 700, color: '#ddd8cc' }}>
                          {prediction.likely_home_score} – {prediction.likely_away_score}
                        </span>
                        {prediction.score_prob != null && (
                          <span style={{ fontSize: '11px', color: '#525050', marginLeft: '8px' }}>
                            {Math.round(prediction.score_prob * 100)}% chance
                          </span>
                        )}
                      </div>
                    )}
                    {isFinished && (
                      <div style={{ fontSize: '11px', color: '#525050', marginTop: '10px', fontStyle: 'italic' }}>
                        Pre-match prediction
                      </div>
                    )}
                  </>
                )
              })() : (
                <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>
                  No prediction
                </div>
              )}
            </div>

            {/* Match facts */}
            <div style={{ marginBottom: '28px' }}>
              <div className="section-header">
                <span style={{ fontFamily: 'Georgia, serif', fontSize: '14px', fontWeight: 700, color: '#eee8dc' }}>
                  Match facts
                </span>
              </div>
              {[
                { label: 'Competition', value: match.season?.competition?.name },
                { label: 'Season', value: match.season?.year },
                { label: 'Round', value: match.round || '—' },
                { label: 'Venue', value: match.venue || '—' },
                { label: 'Kick off', value: kickoff.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) },
                { label: 'Status', value: match.status.charAt(0).toUpperCase() + match.status.slice(1) },
              ].map(f => (
                <div key={f.label} className="stat-row">
                  <span style={{ color: '#525050' }}>{f.label}</span>
                  <span style={{ color: '#ddd8cc', textAlign: 'right', maxWidth: '160px' }}>{f.value}</span>
                </div>
              ))}
            </div>

            {/* Log this match */}
            <div className="cta-box">
              <div style={{ fontFamily: 'Georgia, serif', fontSize: '14px', fontWeight: 700, color: '#eee8dc', marginBottom: '6px' }}>
                {dict.match.didYouWatch}
              </div>
              <p style={{ fontSize: '12px', color: '#8a8278', lineHeight: 1.6, marginBottom: '12px' }}>
                {dict.match.logToDiary}
              </p>
              {isLoggedIn ? (
                <SidebarLogButton
                  matchId={match.id}
                  initialLogged={userInteraction.logged}
                  initialWatchlisted={userInteraction.watchlisted}
                  initialLiked={userInteraction.liked}
                  t={dict.match.actions}
                />
              ) : (
                <Link href="/signup" className="cta-btn-green">
                  {dict.match.logThisMatch}
                </Link>
              )}
            </div>

            {/* More from this competition — related-match posters, not a bare link */}
            <div>
              <div className="section-header">
                <span style={{ fontFamily: 'Georgia, serif', fontSize: '14px', fontWeight: 700, color: '#eee8dc' }}>
                  {dict.match.moreFromCompetition}
                </span>
              </div>
              {related.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px', margin: '10px 0' }}>
                  {related.map((m: any) => (
                    <MatchPosterCard key={m.id} match={m} stats={relatedStats[m.id]} />
                  ))}
                </div>
              )}
              <Link href={`/matches?competition=${match.season?.competition?.slug}`} style={{
                display: 'block',
                fontSize: '13px',
                color: '#c8782a',
                padding: '6px 0',
              }}>
                {interpolate(dict.match.viewAllFixtures, { competition: match.season?.competition?.name ?? '' })}
              </Link>
            </div>

          </div>
        </div>
      </div>
    </div>
  )
}
