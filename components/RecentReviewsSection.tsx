import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { timeAgo } from '@/lib/format'
import { accentFor } from '@/lib/palette'
import Image from 'next/image'
import Link from 'next/link'

// Latest community reviews on the home page — top-level comments with
// the author's star rating for that match (when they rated it).

type Review = {
  id: string
  body: string
  created_at: string
  username: string
  avatar_url: string | null
  match_id: string
  match_label: string
  competition: string | null
  year: string | null
  rating: number | null // 0–5
}

type CommentRow = {
  id: string
  body: string
  created_at: string
  user_id: string
  user: { username: string; avatar_url: string | null } | null
  match: {
    id: string
    kickoff_at: string | null
    home_team: { name: string } | null
    away_team: { name: string } | null
    season: { competition: { name: string } | null } | null
  } | null
}

async function getRecentReviews(): Promise<Review[]> {
  const supabase = createSupabaseAdminClient()

  const { data: comments } = await supabase
    .from('comments')
    .select(`
      id, body, created_at, user_id,
      user:users(username, avatar_url),
      match:matches(
        id, kickoff_at,
        home_team:teams!matches_home_team_id_fkey(name),
        away_team:teams!matches_away_team_id_fkey(name),
        season:seasons(competition:competitions(name))
      )
    `)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .limit(8)

  const rows = ((comments ?? []) as unknown as CommentRow[])
    .filter((c): c is CommentRow & { user: NonNullable<CommentRow['user']>; match: NonNullable<CommentRow['match']> } => !!c.user && !!c.match)
  if (rows.length === 0) return []

  // The author's rating for the reviewed match (10-point scale in DB)
  const { data: ratings } = await supabase
    .from('user_match_ratings')
    .select('user_id, match_id, rating')
    .in('user_id', [...new Set(rows.map(c => c.user_id))])
    .in('match_id', [...new Set(rows.map(c => c.match.id))])
  const ratingByKey = new Map(
    (ratings ?? []).map(r => [`${r.user_id}|${r.match_id}`, Math.round(r.rating / 2)])
  )

  return rows.slice(0, 4).map(c => ({
    id: c.id,
    body: c.body,
    created_at: c.created_at,
    username: c.user.username,
    avatar_url: c.user.avatar_url,
    match_id: c.match.id,
    match_label: `${c.match.home_team?.name ?? '—'} vs ${c.match.away_team?.name ?? '—'}`,
    competition: c.match.season?.competition?.name ?? null,
    year: c.match.kickoff_at ? String(new Date(c.match.kickoff_at).getFullYear()) : null,
    rating: ratingByKey.get(`${c.user_id}|${c.match.id}`) ?? null,
  }))
}

function initials(username: string) {
  const caps = username.replace(/[^A-Z]/g, '')
  return (caps.length >= 2 ? caps.slice(0, 2) : username.slice(0, 2)).toUpperCase()
}

function Stars({ rating }: { rating: number }) {
  return (
    <span style={{ color: '#c8a040', fontSize: '14px', letterSpacing: '2px' }}>
      {'★'.repeat(rating)}
      <span style={{ color: '#3a3a3a' }}>{'☆'.repeat(5 - rating)}</span>
    </span>
  )
}

export default async function RecentReviewsSection() {
  const reviews = await getRecentReviews()
  if (reviews.length === 0) return null

  return (
    <section className="w-full bg-[#14181c]" style={{ padding: '40px 0' }}>
      <div className="page-content">
        <div className="section-header" style={{ borderBottom: 'none', marginBottom: '18px', paddingBottom: 0 }}>
          <h2 style={{
            fontSize: '14px',
            fontWeight: 700,
            color: '#9ab',
            textTransform: 'uppercase',
            letterSpacing: '0.12em',
          }}>
            Recent Reviews
          </h2>
          <Link href="/feed" style={{ fontSize: '13px', color: '#4caf50' }}>
            All reviews →
          </Link>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
          gap: '16px',
        }}>
          {reviews.map(r => {
            const color = accentFor(r.username)
            return (
              <div key={r.id} style={{
                background: '#191e24',
                border: '1px solid #262c34',
                borderRadius: '8px',
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}>
                <Link href={`/members/${r.username}`} style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
                  <span style={{
                    width: '38px', height: '38px', borderRadius: '50%',
                    background: r.avatar_url ? '#2e2e2e' : color,
                    color: '#fff', fontSize: '13px', fontWeight: 700,
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0, overflow: 'hidden',
                  }}>
                    {r.avatar_url
                      ? <Image src={r.avatar_url} alt={r.username} width={38} height={38} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : initials(r.username)}
                  </span>
                  <span>
                    <span style={{ display: 'block', fontSize: '14px', fontWeight: 700, color: '#e6e0d4' }}>{r.username}</span>
                    <span style={{ display: 'block', fontSize: '11px', color: '#6a665c' }}>{timeAgo(r.created_at)}</span>
                  </span>
                </Link>
                <Link href={`/match/${r.match_id}`}>
                  <span style={{ display: 'block', fontSize: '14px', fontWeight: 700, color: '#eee8dc' }}>{r.match_label}</span>
                  <span style={{ display: 'block', fontSize: '12px', color: '#8a8278', marginTop: '2px' }}>
                    {[r.competition, r.year].filter(Boolean).join(' · ')}
                  </span>
                </Link>
                {r.rating !== null && <Stars rating={r.rating} />}
                <p style={{
                  fontSize: '13px',
                  color: '#b6b0a4',
                  lineHeight: 1.6,
                  overflow: 'hidden',
                  display: '-webkit-box',
                  WebkitLineClamp: 4,
                  WebkitBoxOrient: 'vertical' as const,
                }}>
                  {r.body}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
