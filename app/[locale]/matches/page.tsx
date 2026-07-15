import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import Link from '@/components/LocaleLink'
import { unstable_cache } from 'next/cache'
import { Suspense } from 'react'
import { matchBlurb } from '@/lib/match-blurb'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import type { CSSProperties } from 'react'
import MatchFilters from './MatchFilters'
import type { Competition } from './MatchFilters'
import FeaturedMatches from '@/components/FeaturedMatches'
import WeeklySchedule from '@/components/WeeklySchedule'
import RoundSchedule from '@/components/RoundSchedule'
import PosterRating from '@/components/PosterRating'

const PAGE_SIZE = 30

interface MatchRow {
  id: string
  home_score: number | null
  away_score: number | null
  kickoff_at: string
  status: string
  home_team: { name: string } | null
  away_team: { name: string } | null
  season: { competition: { name: string; slug: string } | null } | null
  prediction: { home_win_prob: number; draw_prob: number; away_win_prob: number }[] | null
}

// Competitions change ~never; match lists tolerate 60s staleness. Cache keys
// include the function arguments, so each page/filter combo caches separately.
const getCompetitions = unstable_cache(fetchCompetitions, ['matches-competitions'], { revalidate: 3600 })
const getMatches = unstable_cache(fetchMatches, ['matches-list'], { revalidate: 60 })

async function fetchCompetitions(): Promise<Competition[]> {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('competitions')
    .select('id, name, slug')
    .order('name')
  return (data ?? []) as Competition[]
}

async function fetchMatches(
  page: number,
  status: string,
  competitionSlug: string
): Promise<{ matches: MatchRow[]; total: number }> {
  const supabase = createSupabaseAdminClient()
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  let query = supabase
    .from('matches')
    .select(
      `id, home_score, away_score, kickoff_at, status,
       home_team:teams!matches_home_team_id_fkey(name),
       away_team:teams!matches_away_team_id_fkey(name),
       season:seasons(competition:competitions(name, slug)),
       prediction:match_predictions(home_win_prob, draw_prob, away_win_prob)`,
      { count: 'exact' }
    )
    .order('kickoff_at', { ascending: false })
    .range(from, to)

  if (status) {
    query = query.eq('status', status)
  }

  if (competitionSlug) {
    const { data: comp } = await supabase
      .from('competitions')
      .select('id')
      .eq('slug', competitionSlug)
      .single()

    if (!comp) return { matches: [], total: 0 }

    const { data: seasons } = await supabase
      .from('seasons')
      .select('id')
      .eq('competition_id', comp.id)

    const seasonIds = (seasons ?? []).map((s: { id: string }) => s.id)
    if (seasonIds.length === 0) return { matches: [], total: 0 }

    query = query.in('season_id', seasonIds)
  }

  const { data, error, count } = await query

  if (error) {
    console.error('Matches fetch error:', error.message)
    return { matches: [], total: 0 }
  }

  return { matches: (data ?? []) as unknown as MatchRow[], total: count ?? 0 }
}

// Per-user data, so this is a plain (uncached) request-scoped query — never
// goes through unstable_cache, which is keyed globally and would leak one
// user's ratings to everyone else.
async function getUserRatings(matchIds: string[]): Promise<{ isLoggedIn: boolean; ratings: Record<string, number> }> {
  if (matchIds.length === 0) return { isLoggedIn: false, ratings: {} }
  try {
    const supabase = await createSupabaseServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { isLoggedIn: false, ratings: {} }

    const { data } = await supabase
      .from('user_match_ratings')
      .select('match_id, rating')
      .eq('user_id', user.id)
      .in('match_id', matchIds)

    const ratings: Record<string, number> = {}
    for (const r of data ?? []) {
      ratings[r.match_id] = Math.round(r.rating / 2)
    }
    return { isLoggedIn: true, ratings }
  } catch {
    return { isLoggedIn: false, ratings: {} }
  }
}

function toPercents(h: number, d: number, a: number): [number, number, number] {
  const exact = [h * 100, d * 100, a * 100]
  const floors = exact.map(Math.floor)
  const remainder = 100 - floors.reduce((s, v) => s + v, 0)
  const order = [0, 1, 2].sort((i, j) => (exact[j] - floors[j]) - (exact[i] - floors[i]))
  for (let i = 0; i < remainder; i++) floors[order[i]]++
  return floors as [number, number, number]
}

function PredictionBar({ p }: { p: { home_win_prob: number; draw_prob: number; away_win_prob: number } }) {
  const [h, d, a] = toPercents(p.home_win_prob, p.draw_prob, p.away_win_prob)
  return (
    <div style={{ marginTop: '5px' }}>
      <div style={{ display: 'flex', height: '3px', borderRadius: '2px', overflow: 'hidden', gap: '1px' }}>
        <div style={{ flex: h, background: 'var(--orange)', opacity: 0.85 }} />
        <div style={{ flex: d, background: '#555', opacity: 0.85 }} />
        <div style={{ flex: a, background: '#4a7abf', opacity: 0.85 }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: 'var(--text3)', marginTop: '2px', letterSpacing: '0.02em' }}>
        <span style={{ color: 'var(--orange)' }}>{h}%</span>
        <span>{d}%</span>
        <span style={{ color: '#4a7abf' }}>{a}%</span>
      </div>
    </div>
  )
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function buildUrl(page: number, status: string, competition: string, week: number) {
  const params = new URLSearchParams()
  if (page > 1) params.set('page', String(page))
  if (status) params.set('status', status)
  if (competition) params.set('competition', competition)
  if (week !== 0) params.set('week', String(week))
  const qs = params.toString()
  return `/matches${qs ? '?' + qs : ''}`
}

function getPagination(current: number, total: number): (number | '...')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const pages: (number | '...')[] = [1]
  if (current > 3) pages.push('...')

  const start = Math.max(2, current - 2)
  const end = Math.min(total - 1, current + 2)
  for (let i = start; i <= end; i++) pages.push(i)

  if (current < total - 2) pages.push('...')
  pages.push(total)

  return pages
}

function pageBtnStyle(active: boolean): CSSProperties {
  return {
    padding: '5px 10px',
    borderRadius: '3px',
    fontSize: '13px',
    fontWeight: active ? 700 : 400,
    color: active ? '#fff' : 'var(--text2)',
    background: active ? 'var(--orange)' : 'transparent',
    border: `1px solid ${active ? 'transparent' : 'var(--border)'}`,
    textDecoration: 'none',
    minWidth: '32px',
    textAlign: 'center',
    display: 'inline-block',
  }
}

export default async function MatchesPage(props: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { locale: rawLocale } = await props.params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const sp = await props.searchParams
  const page = Math.max(1, parseInt(String(sp.page ?? '1'), 10))
  const status = String(sp.status ?? '')
  const competition = String(sp.competition ?? '')
  const week = parseInt(String(sp.week ?? '0'), 10)
  const round = String(sp.round ?? '')
  const season = String(sp.season ?? '')

  const [competitions, { matches, total }] = await Promise.all([
    getCompetitions(),
    getMatches(page, status, competition),
  ])
  const { isLoggedIn, ratings } = await getUserRatings(matches.map(m => m.id))

  const totalPages = Math.ceil(total / PAGE_SIZE)
  const pages = getPagination(page, totalPages)

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh', padding: '40px 0' }}>
      <div className="container">

        {!competition && <FeaturedMatches />}

        {competition ? (
          <Suspense fallback={null}>
            <RoundSchedule
              competitionSlug={competition}
              currentSeason={season || undefined}
              currentRound={round || undefined}
            />
          </Suspense>
        ) : (
          <WeeklySchedule weekOffset={week} />
        )}

        <div className="section-header" style={{ marginBottom: '16px' }}>
          <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc', margin: 0 }}>
            {dict.pages.matches.title}
          </h1>
          <span style={{ fontSize: '12px', color: 'var(--text2)' }}>
            {total.toLocaleString()} matches
          </span>
        </div>

        <MatchFilters
          labels={dict.pages.matches}
          competitions={competitions}
          currentStatus={status}
          currentCompetition={competition}
          currentSeason={season}
          currentRound={round}
        />

        <div>
          {matches.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text2)', fontSize: '14px' }}>
              {dict.pages.matches.noMatches}
            </div>
          ) : (
            matches.map((match) => (
              <Link key={match.id} href={`/match/${match.id}`} style={{ display: 'block', textDecoration: 'none' }}>
                <div className="match-row">
                  <div style={{ textAlign: 'right', fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
                    {match.home_team?.name ?? '—'}
                  </div>

                  <div style={{ textAlign: 'center' }}>
                    {match.status === 'live' ? (
                      <>
                        <div style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc', letterSpacing: '0.04em' }}>
                          {match.home_score} – {match.away_score}
                        </div>
                        <div style={{ fontSize: '10px', marginTop: '1px' }}>
                          <span className="live-dot" />
                          <span style={{ color: 'var(--red)', fontWeight: 600 }}>LIVE</span>
                        </div>
                      </>
                    ) : match.status === 'finished' ? (
                      <>
                        <div style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc', letterSpacing: '0.04em' }}>
                          {match.home_score} – {match.away_score}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                          {match.season?.competition?.name ?? ''}
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ fontFamily: 'Georgia, serif', fontSize: '13px', color: 'var(--text2)' }}>
                          vs
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                          {match.season?.competition?.name ?? ''}
                        </div>
                        {match.prediction?.[0] && (
                          <PredictionBar p={match.prediction[0]} />
                        )}
                      </>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
                      {match.away_team?.name ?? '—'}
                    </div>
                    <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                      {formatDate(match.kickoff_at)}
                    </div>
                  </div>
                </div>
                <div style={{
                  textAlign: 'center',
                  fontSize: '11px',
                  fontStyle: 'italic',
                  color: 'var(--text3)',
                  marginTop: '4px',
                  paddingBottom: '2px',
                }}>
                  {matchBlurb(match, match.prediction?.[0] ?? null, null, locale)}
                </div>
                {isLoggedIn && (
                  <PosterRating matchId={match.id} initialRating={ratings[match.id] ?? null} />
                )}
              </Link>
            ))
          )}
        </div>

        {totalPages > 1 && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            marginTop: '32px',
            paddingTop: '24px',
            borderTop: '1px solid var(--border)',
            flexWrap: 'wrap',
          }}>
            {page > 1 && (
              <Link href={buildUrl(page - 1, status, competition, week)} style={pageBtnStyle(false)}>
                ← Prev
              </Link>
            )}

            {pages.map((p, i) =>
              p === '...' ? (
                <span key={`el-${i}`} style={{ color: 'var(--text3)', padding: '5px 4px', fontSize: '13px' }}>
                  …
                </span>
              ) : (
                <Link key={p} href={buildUrl(p, status, competition, week)} style={pageBtnStyle(p === page)}>
                  {p}
                </Link>
              )
            )}

            {page < totalPages && (
              <Link href={buildUrl(page + 1, status, competition, week)} style={pageBtnStyle(false)}>
                Next →
              </Link>
            )}
          </div>
        )}

      </div>
    </div>
  )
}
