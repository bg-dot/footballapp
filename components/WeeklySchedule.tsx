import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { unstable_cache } from 'next/cache'
import Link from 'next/link'

interface MatchRow {
  id: string
  home_score: number | null
  away_score: number | null
  kickoff_at: string
  status: string
  round: string | null
  home_team: { name: string } | null
  away_team: { name: string } | null
  season: { competition: { name: string } | null } | null
}

interface Props {
  weekOffset: number
  competitionSlug?: string  // when set, filters to that competition only
}

function getWeekRange(offset: number): { from: string; to: string; rangeLabel: string } {
  const now = new Date()
  const day = now.getDay()
  const monday = new Date(now)
  monday.setDate(now.getDate() - (day === 0 ? 6 : day - 1) + offset * 7)
  monday.setHours(0, 0, 0, 0)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  sunday.setHours(23, 59, 59, 999)
  const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return { from: monday.toISOString(), to: sunday.toISOString(), rangeLabel: `${fmt(monday)} – ${fmt(sunday)}, ${monday.getFullYear()}` }
}

function weekLabel(offset: number): string {
  if (offset === 0) return 'This Week'
  if (offset === -1) return 'Last Week'
  if (offset === 1) return 'Next Week'
  return offset < 0 ? `${Math.abs(offset)} Weeks Ago` : `In ${offset} Weeks`
}

function buildWeekUrl(offset: number, competitionSlug?: string): string {
  const params = new URLSearchParams()
  if (offset !== 0) params.set('week', String(offset))
  if (competitionSlug) params.set('competition', competitionSlug)
  const qs = params.toString()
  return `/matches${qs ? '?' + qs : ''}`
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1)
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1)
  const same = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  if (same(d, today)) return 'Today'
  if (same(d, yesterday)) return 'Yesterday'
  if (same(d, tomorrow)) return 'Tomorrow'
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })
}

// Cached across requests: /matches is dynamic (per-user ratings), but the
// week's fixture list is the same for everyone. The from/to args are
// midnight-aligned (stable per calendar day), so they form stable cache keys.
const getWeeklyMatches = unstable_cache(fetchWeeklyMatches, ['weekly-schedule'], { revalidate: 60 })

async function fetchWeeklyMatches(from: string, to: string, competitionSlug?: string): Promise<MatchRow[]> {
  const supabase = createSupabaseAdminClient()

  let seasonIds: string[] | null = null

  if (competitionSlug) {
    const { data: comp } = await supabase
      .from('competitions').select('id').eq('slug', competitionSlug).limit(1)
    const compId = (comp as { id: string }[] | null)?.[0]?.id
    if (!compId) return []

    const { data: seasons } = await supabase
      .from('seasons').select('id').eq('competition_id', compId)
    seasonIds = (seasons ?? []).map((s: { id: string }) => s.id)
    if (seasonIds.length === 0) return []
  }

  let query = supabase
    .from('matches')
    .select(`
      id, home_score, away_score, kickoff_at, status, round,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name),
      season:seasons(competition:competitions(name))
    `)
    .gte('kickoff_at', from)
    .lte('kickoff_at', to)
    .order('kickoff_at', { ascending: true })

  if (seasonIds) query = query.in('season_id', seasonIds)

  const { data, error } = await query
  if (error) console.error('WeeklySchedule fetch error:', error.message)
  return (data ?? []) as unknown as MatchRow[]
}

const navLinkStyle = {
  fontSize: '12px',
  color: 'var(--text2)' as const,
  padding: '3px 8px',
  borderRadius: '3px',
  border: '1px solid var(--border)',
  textDecoration: 'none' as const,
}

export default async function WeeklySchedule({ weekOffset, competitionSlug }: Props) {
  const { from, to, rangeLabel } = getWeekRange(weekOffset)
  const matches = await getWeeklyMatches(from, to, competitionSlug)

  const dayMap = new Map<string, MatchRow[]>()
  for (const m of matches) {
    const key = m.kickoff_at.slice(0, 10)
    if (!dayMap.has(key)) dayMap.set(key, [])
    dayMap.get(key)!.push(m)
  }
  const days = Array.from(dayMap.entries()).map(([date, ms]) => ({
    label: formatDayLabel(ms[0].kickoff_at),
    date,
    matches: ms,
  }))

  const prevUrl = buildWeekUrl(weekOffset - 1, competitionSlug)
  const nextUrl = buildWeekUrl(weekOffset + 1, competitionSlug)

  return (
    <div style={{ marginBottom: '40px' }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: '16px', paddingBottom: '8px', borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
          <span style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
            {weekLabel(weekOffset)}
          </span>
          <span style={{ fontSize: '12px', color: 'var(--text2)' }}>{rangeLabel}</span>
        </div>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <Link href={prevUrl} style={navLinkStyle}>← Prev</Link>
          {weekOffset !== 0 && (
            <Link href={buildWeekUrl(0, competitionSlug)} style={{ ...navLinkStyle, color: 'var(--orange)' }}>Today</Link>
          )}
          <Link href={nextUrl} style={navLinkStyle}>Next →</Link>
        </div>
      </div>

      {days.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text2)', fontSize: '14px' }}>
          No matches this week.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {days.map((day) => (
            <div key={day.date}>
              <div style={{
                fontSize: '11px', fontWeight: 700, letterSpacing: '0.07em',
                textTransform: 'uppercase', color: 'var(--orange)',
                marginBottom: '6px', paddingBottom: '5px', borderBottom: '1px solid var(--border)',
              }}>
                {day.label}
              </div>
              {day.matches.map((match) => (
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
                          {/* show round for tournaments, competition name for global view */}
                          <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                            {competitionSlug
                              ? (match.round ?? '')
                              : (match.season?.competition?.name ?? '')}
                          </div>
                        </>
                      ) : (
                        <>
                          <div style={{ fontFamily: 'Georgia, serif', fontSize: '13px', color: 'var(--text2)' }}>vs</div>
                          <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                            {competitionSlug
                              ? (match.round ?? '')
                              : (match.season?.competition?.name ?? '')}
                          </div>
                        </>
                      )}
                    </div>
                    <div>
                      <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
                        {match.away_team?.name ?? '—'}
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                        {new Date(match.kickoff_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
