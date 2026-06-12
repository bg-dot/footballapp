import { createSupabaseAdminClient } from '@/lib/supabase-server'
import Link from 'next/link'

// ── FIFA World Cup 2026 hub ─────────────────────────────────────
// Special tournament page: today's matches, group standings (12 groups,
// 48 teams) and the knockout bracket from Round of 32 to the Final.

export const revalidate = 300

const GOLD = '#c8a040'
const GOLD_DIM = '#8a7030'

type TeamRef = { id: string; name: string; logo_url: string | null } | null

type WcMatch = {
  id: string
  status: string
  kickoff_at: string
  round: string | null
  home_score: number | null
  away_score: number | null
  home_team: TeamRef
  away_team: TeamRef
}

type StandingRow = {
  team_id: string
  group_name: string | null
  position: number
  played: number
  won: number
  drawn: number
  lost: number
  goal_difference: number
  points: number
  team: TeamRef
}

async function getWorldCupData() {
  const supabase = createSupabaseAdminClient()

  const { data: comp } = await supabase
    .from('competitions')
    .select('id, name')
    .eq('slug', 'world-cup')
    .single()
  if (!comp) return null

  const { data: seasons } = await supabase
    .from('seasons')
    .select('id, year')
    .eq('competition_id', comp.id)
    .order('year', { ascending: false })
    .limit(1)
  const season = seasons?.[0]
  if (!season) return null

  const [matchesRes, standingsRes] = await Promise.all([
    supabase
      .from('matches')
      .select(`
        id, status, kickoff_at, round, home_score, away_score,
        home_team:teams!matches_home_team_id_fkey(id, name, logo_url),
        away_team:teams!matches_away_team_id_fkey(id, name, logo_url)
      `)
      .eq('season_id', season.id)
      .order('kickoff_at', { ascending: true }),
    supabase
      .from('standings')
      .select('team_id, group_name, position, played, won, drawn, lost, goal_difference, points, team:teams(id, name, logo_url)')
      .eq('season_id', season.id)
      .order('position', { ascending: true }),
  ])

  return {
    year: season.year as string,
    matches: (matchesRes.data ?? []) as unknown as WcMatch[],
    standings: (standingsRes.data ?? []) as unknown as StandingRow[],
  }
}

// ── Round helpers ───────────────────────────────────────────────

const KNOCKOUT_STAGES: { key: string; label: string; test: (r: string) => boolean }[] = [
  { key: 'r32', label: 'Round of 32', test: r => /round of 32|1\/16/i.test(r) },
  { key: 'r16', label: 'Round of 16', test: r => /round of 16|1\/8/i.test(r) },
  { key: 'qf', label: 'Quarter-finals', test: r => /quarter/i.test(r) },
  { key: 'sf', label: 'Semi-finals', test: r => /semi/i.test(r) },
  { key: '3rd', label: 'Third place', test: r => /third|3rd/i.test(r) },
  { key: 'final', label: 'Final', test: r => /final/i.test(r) && !/semi|quarter|third|3rd/i.test(r) },
]

function knockoutStage(round: string | null) {
  if (!round) return null
  // Check most specific patterns first so "Quarterfinals" doesn't land in "Final".
  for (const stage of KNOCKOUT_STAGES) {
    if (stage.key === 'final') continue
    if (stage.test(round)) return stage.key
  }
  return KNOCKOUT_STAGES.find(s => s.key === 'final')!.test(round) ? 'final' : null
}

function isSameDay(a: Date, b: Date) {
  return a.getUTCFullYear() === b.getUTCFullYear()
    && a.getUTCMonth() === b.getUTCMonth()
    && a.getUTCDate() === b.getUTCDate()
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

// ── Small presentational pieces ─────────────────────────────────

function TeamCell({ team, right }: { team: TeamRef; right?: boolean }) {
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '7px',
      flexDirection: right ? 'row-reverse' : 'row',
    }}>
      {team?.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={team.logo_url} alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
      ) : (
        <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#242424', display: 'inline-block' }} />
      )}
      <span>{team?.name ?? 'TBD'}</span>
    </span>
  )
}

function MatchRow({ m }: { m: WcMatch }) {
  const played = m.home_score !== null && m.away_score !== null
  const live = m.status === 'live' || m.status === 'halftime'
  return (
    <Link href={`/match/${m.id}`} style={{ textDecoration: 'none' }}>
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto 1fr',
        alignItems: 'center',
        gap: '10px',
        padding: '9px 12px',
        borderRadius: '6px',
        background: live ? 'rgba(200,160,64,0.08)' : '#1a1a1a',
        border: `1px solid ${live ? GOLD_DIM : '#262626'}`,
        fontSize: '13px',
        color: '#ddd8cc',
      }}>
        <div style={{ textAlign: 'right' }}><TeamCell team={m.home_team} right /></div>
        <div style={{
          textAlign: 'center',
          minWidth: '64px',
          fontFamily: 'Georgia, serif',
          fontWeight: 700,
          color: live ? GOLD : played ? '#eee8dc' : '#525050',
          fontSize: played || live ? '15px' : '11px',
        }}>
          {played || live ? `${m.home_score} – ${m.away_score}` : fmtTime(m.kickoff_at)}
          {live && <span style={{ display: 'block', fontSize: '9px', color: GOLD, letterSpacing: '0.1em' }}>LIVE</span>}
        </div>
        <div><TeamCell team={m.away_team} /></div>
      </div>
    </Link>
  )
}

function BracketCard({ m }: { m: WcMatch }) {
  const played = m.home_score !== null && m.away_score !== null
  const live = m.status === 'live' || m.status === 'halftime'
  const homeWon = played && m.home_score! > m.away_score!
  const awayWon = played && m.away_score! > m.home_score!
  return (
    <Link href={`/match/${m.id}`} style={{ textDecoration: 'none' }}>
      <div style={{
        background: '#1a1a1a',
        border: `1px solid ${live ? GOLD_DIM : '#262626'}`,
        borderRadius: '6px',
        padding: '8px 10px',
        fontSize: '12px',
        color: '#ddd8cc',
        minWidth: '170px',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', opacity: awayWon ? 0.55 : 1 }}>
          <TeamCell team={m.home_team} />
          <span style={{ fontFamily: 'Georgia, serif', fontWeight: 700, color: live ? GOLD : '#eee8dc' }}>
            {m.home_score ?? ''}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginTop: '4px', opacity: homeWon ? 0.55 : 1 }}>
          <TeamCell team={m.away_team} />
          <span style={{ fontFamily: 'Georgia, serif', fontWeight: 700, color: live ? GOLD : '#eee8dc' }}>
            {m.away_score ?? ''}
          </span>
        </div>
        <div style={{ marginTop: '5px', fontSize: '10px', color: '#525050' }}>
          {live ? <span style={{ color: GOLD }}>LIVE</span> : played ? 'FT' : `${fmtDate(m.kickoff_at)} · ${fmtTime(m.kickoff_at)}`}
        </div>
      </div>
    </Link>
  )
}

// ── Page ────────────────────────────────────────────────────────

export default async function WorldCupPage() {
  const data = await getWorldCupData()

  if (!data) {
    return (
      <div className="container" style={{ padding: '60px 20px' }}>
        <h1 style={{ fontFamily: 'Georgia, serif', color: '#eee8dc' }}>FIFA World Cup</h1>
        <p style={{ color: '#525050', marginTop: '8px' }}>No World Cup data available yet.</p>
      </div>
    )
  }

  const { year, matches, standings } = data
  const now = new Date()

  const todays = matches.filter(m => isSameDay(new Date(m.kickoff_at), now))
  const recent = matches
    .filter(m => m.status === 'finished' && !isSameDay(new Date(m.kickoff_at), now))
    .slice(-6)
    .reverse()
  const upcoming = matches
    .filter(m => m.status !== 'finished' && new Date(m.kickoff_at) > now && !isSameDay(new Date(m.kickoff_at), now))
    .slice(0, 6)

  // Group standings, keyed by group name (Group A … Group L).
  const groups = new Map<string, StandingRow[]>()
  for (const row of standings) {
    if (!row.group_name) continue
    let arr = groups.get(row.group_name)
    if (!arr) { arr = []; groups.set(row.group_name, arr) }
    arr.push(row)
  }
  const groupNames = [...groups.keys()].sort()

  // Knockout bracket columns.
  const bracket = new Map<string, WcMatch[]>()
  for (const m of matches) {
    const stage = knockoutStage(m.round)
    if (!stage) continue
    let arr = bracket.get(stage)
    if (!arr) { arr = []; bracket.set(stage, arr) }
    arr.push(m)
  }
  const bracketStages = KNOCKOUT_STAGES.filter(s => bracket.has(s.key))

  return (
    <div>
      {/* ── Tournament header ── */}
      <div style={{
        background: `linear-gradient(160deg, #16202c 0%, #101418 55%, #1c1610 100%)`,
        borderBottom: `1px solid ${GOLD_DIM}`,
        padding: '72px 0 36px',
      }}>
        <div className="container" style={{ padding: '0 20px' }}>
          <div style={{
            fontSize: '11px',
            fontWeight: 700,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: GOLD,
            marginBottom: '10px',
          }}>
            Tournament special
          </div>
          <h1 style={{
            fontFamily: 'Georgia, serif',
            fontSize: '34px',
            fontWeight: 700,
            color: '#eee8dc',
            lineHeight: 1.1,
          }}>
            FIFA World Cup <span style={{ color: GOLD }}>{year}</span>
          </h1>
          <p style={{ fontSize: '14px', color: '#8a8278', marginTop: '8px', maxWidth: '560px' }}>
            48 teams. 12 groups. One trophy. Every match, every group and the full
            road to the final — all in one place.
          </p>
        </div>
      </div>

      <div className="container" style={{ padding: '32px 20px 60px' }}>

        {/* ── Today ── */}
        {todays.length > 0 && (
          <section style={{ marginBottom: '40px' }}>
            <h2 style={{
              fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '0.1em', color: GOLD, marginBottom: '12px',
            }}>
              Today at the World Cup
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '8px' }}>
              {todays.map(m => <MatchRow key={m.id} m={m} />)}
            </div>
          </section>
        )}

        {/* ── Knockout bracket ── */}
        {bracketStages.length > 0 && (
          <section style={{ marginBottom: '44px' }}>
            <h2 style={{
              fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '0.1em', color: GOLD, marginBottom: '12px',
            }}>
              Road to the final
            </h2>
            <div style={{ overflowX: 'auto', paddingBottom: '8px' }}>
              <div style={{ display: 'flex', gap: '18px', alignItems: 'stretch', minWidth: 'min-content' }}>
                {bracketStages.map(stage => {
                  const stageMatches = bracket.get(stage.key)!
                    .sort((a, b) => new Date(a.kickoff_at).getTime() - new Date(b.kickoff_at).getTime())
                  return (
                    <div key={stage.key} style={{ display: 'flex', flexDirection: 'column' }}>
                      <div style={{
                        fontSize: '11px', fontWeight: 700, color: '#8a8278',
                        textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '10px',
                        textAlign: 'center',
                      }}>
                        {stage.label}
                      </div>
                      <div style={{
                        display: 'flex', flexDirection: 'column', gap: '10px',
                        justifyContent: 'space-around', flex: 1,
                      }}>
                        {stageMatches.map(m => <BracketCard key={m.id} m={m} />)}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        )}

        {/* ── Groups ── */}
        {groupNames.length > 0 && (
          <section style={{ marginBottom: '44px' }}>
            <h2 style={{
              fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '0.1em', color: GOLD, marginBottom: '12px',
            }}>
              Group stage
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '14px' }}>
              {groupNames.map(name => (
                <div key={name} style={{
                  background: '#1a1a1a',
                  border: '1px solid #262626',
                  borderRadius: '8px',
                  overflow: 'hidden',
                }}>
                  <div style={{
                    padding: '9px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#eee8dc',
                    background: 'rgba(200,160,64,0.08)',
                    borderBottom: `1px solid #262626`,
                  }}>
                    {name}
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ color: '#525050', fontSize: '10px', textTransform: 'uppercase' }}>
                        <th style={{ textAlign: 'left', padding: '6px 14px', fontWeight: 600 }}>Team</th>
                        <th style={{ padding: '6px 4px', fontWeight: 600 }}>P</th>
                        <th style={{ padding: '6px 4px', fontWeight: 600 }}>GD</th>
                        <th style={{ padding: '6px 14px 6px 4px', fontWeight: 600 }}>Pts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups.get(name)!.map((row, i) => (
                        <tr key={row.team_id} style={{
                          color: '#ddd8cc',
                          borderTop: '1px solid #222',
                          background: i < 2 ? 'rgba(200,160,64,0.04)' : 'transparent',
                        }}>
                          <td style={{ padding: '7px 14px' }}>
                            <span style={{ color: i < 2 ? GOLD : '#525050', marginRight: '8px', fontSize: '11px' }}>{row.position}</span>
                            <TeamCell team={row.team} />
                          </td>
                          <td style={{ textAlign: 'center', color: '#8a8278' }}>{row.played}</td>
                          <td style={{ textAlign: 'center', color: '#8a8278' }}>{row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}</td>
                          <td style={{ textAlign: 'center', padding: '7px 14px 7px 4px', fontWeight: 700, color: '#eee8dc' }}>{row.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── Results + Fixtures ── */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '28px' }}>
          {recent.length > 0 && (
            <section>
              <h2 style={{
                fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
                letterSpacing: '0.1em', color: GOLD, marginBottom: '12px',
              }}>
                Latest results
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {recent.map(m => (
                  <div key={m.id}>
                    <div style={{ fontSize: '10px', color: '#525050', margin: '0 0 3px 2px' }}>
                      {m.round} · {fmtDate(m.kickoff_at)}
                    </div>
                    <MatchRow m={m} />
                  </div>
                ))}
              </div>
            </section>
          )}
          {upcoming.length > 0 && (
            <section>
              <h2 style={{
                fontSize: '12px', fontWeight: 700, textTransform: 'uppercase',
                letterSpacing: '0.1em', color: GOLD, marginBottom: '12px',
              }}>
                Coming up
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {upcoming.map(m => (
                  <div key={m.id}>
                    <div style={{ fontSize: '10px', color: '#525050', margin: '0 0 3px 2px' }}>
                      {m.round} · {fmtDate(m.kickoff_at)}
                    </div>
                    <MatchRow m={m} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

      </div>
    </div>
  )
}
