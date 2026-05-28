import { createSupabaseAdminClient } from '@/lib/supabase-server'
import Link from 'next/link'
import RoundSelect from './RoundSelect'
import SeasonSelect from './SeasonSelect'

interface MatchRow {
  id: string
  home_score: number | null
  away_score: number | null
  kickoff_at: string
  status: string
  home_team: { name: string } | null
  away_team: { name: string } | null
}

interface SeasonRow { id: string; year: string }

interface Props {
  competitionSlug: string
  currentSeason?: string
  currentRound?: string
  basePath?: string
}

async function getCompetitionId(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  slug: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from('competitions')
    .select('id')
    .eq('slug', slug)
    .limit(1)
  if (error) console.error(`RoundSchedule getCompetitionId("${slug}"):`, error.message)
  return (data as { id: string }[] | null)?.[0]?.id ?? null
}

async function getSeasons(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  competitionId: string
): Promise<SeasonRow[]> {
  const { data, error } = await supabase
    .from('seasons')
    .select('id, year')
    .eq('competition_id', competitionId)
    .order('year', { ascending: false })
  if (error) console.error('RoundSchedule getSeasons:', error.message)
  return (data ?? []) as SeasonRow[]
}

async function getRounds(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  seasonIds: string[]
): Promise<{ round: string; earliest: string }[]> {
  const { data, error } = await supabase
    .from('matches')
    .select('round, kickoff_at')
    .in('season_id', seasonIds)
    .not('round', 'is', null)
    .order('kickoff_at', { ascending: true })
  if (error) console.error('RoundSchedule getRounds:', error.message)

  const seen = new Map<string, string>()
  for (const row of (data ?? []) as { round: string; kickoff_at: string }[]) {
    if (row.round && !seen.has(row.round)) seen.set(row.round, row.kickoff_at)
  }
  return Array.from(seen.entries()).map(([round, earliest]) => ({ round, earliest }))
}

function findCurrentRound(rounds: { round: string; earliest: string }[]): string {
  const now = new Date().toISOString()
  let best = rounds[0]
  for (const r of rounds) {
    if (r.earliest <= now) best = r
    else break
  }
  return best.round
}

async function getMatchesForRound(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  seasonIds: string[],
  round: string
): Promise<MatchRow[]> {
  const { data, error } = await supabase
    .from('matches')
    .select(`
      id, home_score, away_score, kickoff_at, status,
      home_team:teams!matches_home_team_id_fkey(name),
      away_team:teams!matches_away_team_id_fkey(name)
    `)
    .in('season_id', seasonIds)
    .eq('round', round)
    .order('kickoff_at', { ascending: true })
  if (error) console.error('RoundSchedule getMatchesForRound:', error.message)
  return (data ?? []) as unknown as MatchRow[]
}

function buildRoundUrl(competitionSlug: string, season: string, round: string, basePath: string): string {
  const params = new URLSearchParams()
  if (basePath === '/matches') params.set('competition', competitionSlug)
  params.set('season', season)
  params.set('round', round)
  return `${basePath}?${params.toString()}`
}

const navBtnStyle = {
  fontSize: '12px',
  color: 'var(--text2)' as const,
  padding: '3px 8px',
  borderRadius: '3px',
  border: '1px solid var(--border)',
  textDecoration: 'none' as const,
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '40px' }}>
      {children}
    </div>
  )
}

export default async function RoundSchedule({ competitionSlug, currentSeason, currentRound, basePath = '/matches' }: Props) {
  const supabase = createSupabaseAdminClient()

  const competitionId = await getCompetitionId(supabase, competitionSlug)
  if (!competitionId) {
    return (
      <Shell>
        <div style={{ fontSize: '13px', color: 'var(--text2)', padding: '16px 0' }}>
          Competition not found.
        </div>
      </Shell>
    )
  }

  const seasons = await getSeasons(supabase, competitionId)
  if (seasons.length === 0) {
    return (
      <Shell>
        <div style={{ fontSize: '13px', color: 'var(--text2)', padding: '16px 0' }}>
          No season data available yet.
        </div>
      </Shell>
    )
  }

  // Season years for the selector — only show the "base" year of each competition season
  const seasonYears = [...new Set(seasons.map((s) => s.year))]
  const activeSeason = seasons.find((s) => s.year === currentSeason) ?? seasons[0]

  // use ALL season IDs for this year — knockout rounds may live in a different
  // season record than the group stage if the sync ran in multiple batches
  const activeYearIds = seasons.filter((s) => s.year === activeSeason.year).map((s) => s.id)

  // Tournaments (UCL etc.) store knockout rounds under the following year's season record
  // because the sync ran across the calendar year boundary. Include next year's IDs too.
  const TOURNAMENT_SLUGS = new Set([
    'champions-league', 'europa-league', 'conference-league',
    'world-cup', 'euro', 'copa-america',
  ])
  const nextYear = String(parseInt(activeSeason.year, 10) + 1)
  const nextYearIds = TOURNAMENT_SLUGS.has(competitionSlug)
    ? seasons.filter((s) => s.year === nextYear).map((s) => s.id)
    : []
  const roundSeasonIds = nextYearIds.length > 0
    ? [...new Set([...activeYearIds, ...nextYearIds])]
    : activeYearIds

  const rounds = await getRounds(supabase, roundSeasonIds)

  // ── Header (always rendered) ───────────────────────────────
  const header = (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: '16px',
      paddingBottom: '8px',
      borderBottom: '1px solid var(--border)',
      gap: '12px',
      flexWrap: 'wrap',
    }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <SeasonSelect
          seasons={seasonYears}
          currentSeason={activeSeason.year}
          competitionSlug={competitionSlug}
          basePath={basePath}
        />
        {rounds.length > 0 && (() => {
          const roundNames = rounds.map((r) => r.round)
          const activeRound = (currentRound && roundNames.includes(currentRound))
            ? currentRound
            : findCurrentRound(rounds)
          return (
            <RoundSelect
              rounds={roundNames}
              currentRound={activeRound}
              competitionSlug={competitionSlug}
              season={activeSeason.year}
              basePath={basePath}
            />
          )
        })()}
      </div>

      {rounds.length > 0 && (() => {
        const roundNames = rounds.map((r) => r.round)
        const activeRound = (currentRound && roundNames.includes(currentRound))
          ? currentRound
          : findCurrentRound(rounds)
        const idx = roundNames.indexOf(activeRound)
        const prevRound = idx > 0 ? roundNames[idx - 1] : null
        const nextRound = idx < roundNames.length - 1 ? roundNames[idx + 1] : null
        return (
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            {prevRound
              ? <Link href={buildRoundUrl(competitionSlug, activeSeason.year, prevRound, basePath)} style={navBtnStyle}>← Prev</Link>
              : <span style={{ ...navBtnStyle, opacity: 0.3 }}>← Prev</span>}
            {nextRound
              ? <Link href={buildRoundUrl(competitionSlug, activeSeason.year, nextRound, basePath)} style={navBtnStyle}>Next →</Link>
              : <span style={{ ...navBtnStyle, opacity: 0.3 }}>Next →</span>}
          </div>
        )
      })()}
    </div>
  )

  if (rounds.length === 0) {
    return (
      <Shell>
        {header}
        <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text2)', fontSize: '14px' }}>
          No round data available for this season.
        </div>
      </Shell>
    )
  }

  const roundNames = rounds.map((r) => r.round)
  const activeRound = (currentRound && roundNames.includes(currentRound))
    ? currentRound
    : findCurrentRound(rounds)

  const matches = await getMatchesForRound(supabase, roundSeasonIds, activeRound)

  return (
    <Shell>
      {header}
      {matches.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text2)', fontSize: '14px' }}>
          No matches found for this round.
        </div>
      ) : (
        <div>
          {matches.map((match) => (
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
                    <div style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc', letterSpacing: '0.04em' }}>
                      {match.home_score} – {match.away_score}
                    </div>
                  ) : (
                    <>
                      <div style={{ fontFamily: 'Georgia, serif', fontSize: '13px', color: 'var(--text2)' }}>vs</div>
                      <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                        {new Date(match.kickoff_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                      </div>
                    </>
                  )}
                </div>
                <div>
                  <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
                    {match.away_team?.name ?? '—'}
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                    {new Date(match.kickoff_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </Shell>
  )
}
