import { createSupabaseAdminClient } from '@/lib/supabase-server'
import Link from 'next/link'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { localizedAlternates } from '@/lib/i18n/metadata'
import type { Metadata } from 'next'

export async function generateMetadata(
  { params }: { params: Promise<{ locale: string }> }
): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const title = locale === 'tr' ? 'FIFA Dünya Kupası 2026' : 'FIFA World Cup 2026'
  const description = locale === 'tr'
    ? 'FIFA Dünya Kupası 2026: bugünün maçları, gruplar, eleme turu ve puan durumu — hepsi 90X’te.'
    : "FIFA World Cup 2026: today's matches, the knockout bracket and every group table, on 90X."
  return {
    title,
    description,
    alternates: localizedAlternates('/world-cup', locale),
    openGraph: { title, description, type: 'website', url: locale === 'tr' ? '/tr/world-cup' : '/world-cup' },
  }
}

// ── FIFA World Cup 2026 hub ─────────────────────────────────────
// Tournament special: today's matches, the knockout bracket and all
// 12 group tables, dressed in a pastel festival palette. Groups come
// from `standings.group_name` (populated by scripts/bsd-worldcup.js),
// with a fallback that derives them from "Group X" markers in
// matches.round.

export const revalidate = 300

// FIFA 26 brand palette — bold red/blue/purple/green stripes, rotating
// per group/stage.
const PASTELS = [
  '#e8112d', // FIFA red
  '#3358e0', // electric blue
  '#7b61d6', // violet
  '#00b07c', // green
  '#f47c20', // orange
  '#c9b6f0', // lilac
  '#27c4c1', // teal
]
const pastel = (i: number) => PASTELS[i % PASTELS.length]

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
  { key: 'r32', label: 'Round of 32', test: r => /round of 32|1\/16|play-?off/i.test(r) },
  { key: 'r16', label: 'Round of 16', test: r => /round of 16|last.?16|1\/8/i.test(r) },
  { key: 'qf', label: 'Quarter-finals', test: r => /quarter/i.test(r) },
  { key: 'sf', label: 'Semi-finals', test: r => /semi/i.test(r) },
  { key: '3rd', label: 'Third place', test: r => /third|3rd/i.test(r) },
  { key: 'final', label: 'Final', test: r => /final/i.test(r) && !/semi|quarter|third|3rd/i.test(r) },
]

function knockoutStage(round: string | null) {
  if (!round) return null
  for (const stage of KNOCKOUT_STAGES) {
    if (stage.key === 'final') continue
    if (stage.test(round)) return stage.key
  }
  return KNOCKOUT_STAGES.find(s => s.key === 'final')!.test(round) ? 'final' : null
}

// Fallback group tables, derived from "Group X" markers in matches.round.
function standingsFromMatches(matches: WcMatch[]): StandingRow[] {
  const groupOf = new Map<string, string>() // team id -> Group X
  const teams = new Map<string, TeamRef>()
  const stats = new Map<string, { played: number; won: number; drawn: number; lost: number; gf: number; ga: number; points: number }>()
  const get = (id: string) => {
    let s = stats.get(id)
    if (!s) { s = { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 }; stats.set(id, s) }
    return s
  }

  for (const m of matches) {
    const groupMatch = m.round?.match(/Group ([A-L])\b/i)
    if (!groupMatch || !m.home_team || !m.away_team) continue
    const group = `Group ${groupMatch[1].toUpperCase()}`
    groupOf.set(m.home_team.id, group)
    groupOf.set(m.away_team.id, group)
    teams.set(m.home_team.id, m.home_team)
    teams.set(m.away_team.id, m.away_team)

    if (m.status !== 'finished' || m.home_score === null || m.away_score === null) {
      get(m.home_team.id); get(m.away_team.id)
      continue
    }
    const h = get(m.home_team.id)
    const a = get(m.away_team.id)
    h.played++; a.played++
    h.gf += m.home_score; h.ga += m.away_score
    a.gf += m.away_score; a.ga += m.home_score
    if (m.home_score > m.away_score) { h.won++; h.points += 3; a.lost++ }
    else if (m.home_score < m.away_score) { a.won++; a.points += 3; h.lost++ }
    else { h.drawn++; a.drawn++; h.points++; a.points++ }
  }

  const rows: StandingRow[] = []
  const byGroup = new Map<string, string[]>()
  for (const [teamId, group] of groupOf) {
    let arr = byGroup.get(group)
    if (!arr) { arr = []; byGroup.set(group, arr) }
    arr.push(teamId)
  }
  for (const [group, teamIds] of byGroup) {
    const sorted = teamIds
      .map(id => ({ id, s: stats.get(id)! }))
      .sort((x, y) => y.s.points - x.s.points || (y.s.gf - y.s.ga) - (x.s.gf - x.s.ga) || y.s.gf - x.s.gf)
    sorted.forEach(({ id, s }, i) => {
      rows.push({
        team_id: id,
        group_name: group,
        position: i + 1,
        played: s.played,
        won: s.won,
        drawn: s.drawn,
        lost: s.lost,
        goal_difference: s.gf - s.ga,
        points: s.points,
        team: teams.get(id) ?? null,
      })
    })
  }
  return rows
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

function SectionTitle({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <h2 style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '10px',
      fontSize: '13px',
      fontWeight: 800,
      textTransform: 'uppercase',
      letterSpacing: '0.12em',
      color,
      marginBottom: '14px',
    }}>
      <span style={{ width: '22px', height: '4px', borderRadius: '2px', background: color, display: 'inline-block' }} />
      {children}
    </h2>
  )
}

function TeamCell({ team, right }: { team: TeamRef; right?: boolean }) {
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '7px',
      flexDirection: right ? 'row-reverse' : 'row',
      minWidth: 0,
      maxWidth: '100%',
    }}>
      {team?.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={team.logo_url} alt="" style={{ width: 18, height: 18, objectFit: 'contain', flexShrink: 0 }} />
      ) : (
        <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#242424', display: 'inline-block', flexShrink: 0 }} />
      )}
      {/* Long names (Bosnia-Herzegovina…) truncate instead of resizing rows */}
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{team?.name ?? 'TBD'}</span>
    </span>
  )
}

function MatchRow({ m, accent }: { m: WcMatch; accent: string }) {
  const played = m.home_score !== null && m.away_score !== null
  const live = m.status === 'live' || m.status === 'halftime'
  return (
    <Link href={`/match/${m.id}`} style={{ textDecoration: 'none' }}>
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr auto 1fr',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 12px',
        borderRadius: '8px',
        background: live ? `${accent}1f` : '#1c1c1c',
        border: `1px solid ${live ? accent : '#2a2a2a'}`,
        borderLeft: `4px solid ${accent}`,
        fontSize: '13px',
        color: '#e6e0d4',
      }}>
        <div style={{ textAlign: 'right', minWidth: 0, display: 'flex', justifyContent: 'flex-end' }}><TeamCell team={m.home_team} right /></div>
        <div style={{
          textAlign: 'center',
          minWidth: '64px',
          fontFamily: 'Georgia, serif',
          fontWeight: 700,
          color: live ? accent : played ? '#f5f0e6' : '#6a665c',
          fontSize: played || live ? '15px' : '11px',
        }}>
          {played || live ? `${m.home_score} – ${m.away_score}` : fmtTime(m.kickoff_at)}
          {live && <span style={{ display: 'block', fontSize: '9px', color: accent, letterSpacing: '0.1em' }}>LIVE</span>}
        </div>
        <div style={{ minWidth: 0, display: 'flex' }}><TeamCell team={m.away_team} /></div>
      </div>
    </Link>
  )
}

function BracketCard({ m, accent }: { m: WcMatch; accent: string }) {
  const played = m.home_score !== null && m.away_score !== null
  const live = m.status === 'live' || m.status === 'halftime'
  const homeWon = played && m.home_score! > m.away_score!
  const awayWon = played && m.away_score! > m.home_score!
  return (
    <Link href={`/match/${m.id}`} style={{ textDecoration: 'none' }}>
      <div style={{
        background: '#1c1c1c',
        border: `1px solid ${live ? accent : '#2a2a2a'}`,
        borderTop: `3px solid ${accent}`,
        borderRadius: '8px',
        padding: '8px 10px',
        fontSize: '12px',
        color: '#e6e0d4',
        minWidth: '178px',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', opacity: awayWon ? 0.5 : 1 }}>
          <TeamCell team={m.home_team} />
          <span style={{ fontFamily: 'Georgia, serif', fontWeight: 700, color: live ? accent : '#f5f0e6' }}>
            {m.home_score ?? ''}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginTop: '4px', opacity: homeWon ? 0.5 : 1 }}>
          <TeamCell team={m.away_team} />
          <span style={{ fontFamily: 'Georgia, serif', fontWeight: 700, color: live ? accent : '#f5f0e6' }}>
            {m.away_score ?? ''}
          </span>
        </div>
        <div style={{ marginTop: '5px', fontSize: '10px', color: '#6a665c' }}>
          {live ? <span style={{ color: accent, fontWeight: 700 }}>LIVE</span> : played ? 'FT' : `${fmtDate(m.kickoff_at)} · ${fmtTime(m.kickoff_at)}`}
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

  // Group standings — DB first, matches.round fallback.
  const groupRows = standings.some(r => r.group_name)
    ? standings.filter(r => r.group_name)
    : standingsFromMatches(matches)
  const groups = new Map<string, StandingRow[]>()
  for (const row of groupRows) {
    let arr = groups.get(row.group_name!)
    if (!arr) { arr = []; groups.set(row.group_name!, arr) }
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
    <div style={{
      background: 'linear-gradient(175deg, #1c1230 0%, #131c30 30%, #122420 60%, #241218 100%)',
    }}>
      {/* ── Tournament header (slides under the fixed navbar) ── */}
      <div style={{
        position: 'relative',
        overflow: 'hidden',
        marginTop: '-52px',
        background: '#160f24',
        padding: '130px 0 0',
      }}>
        {/* FIFA-26-style bold diagonal stripes */}
        <div aria-hidden style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: `repeating-linear-gradient(115deg, ${PASTELS.map((c, i) => `${c} ${i * 90}px, ${c} ${i * 90 + 90}px`).join(', ')})`,
          opacity: 0.16,
        }} />
        <div aria-hidden style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: 'linear-gradient(180deg, rgba(15,10,26,0.55) 0%, rgba(15,10,26,0.25) 55%, rgba(15,10,26,0.75) 100%)',
        }} />

        <div className="container" style={{ padding: '0 20px', position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '26px', flexWrap: 'wrap' }}>
            {/* FIFA-style white logo tile */}
            <div style={{
              background: '#ffffff',
              borderRadius: '20px',
              padding: '12px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
              flexShrink: 0,
            }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logos/world-cup.png"
                alt="FIFA World Cup"
                style={{ width: 76, height: 76, objectFit: 'contain', display: 'block' }}
              />
            </div>
            <div>
              <div style={{
                display: 'inline-block',
                fontSize: '11px',
                fontWeight: 800,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: '#ffffff',
                background: PASTELS[0],
                borderRadius: '999px',
                padding: '5px 14px',
                marginBottom: '12px',
              }}>
                Tournament special
              </div>
              <h1 style={{
                fontFamily: 'Georgia, serif',
                fontSize: '42px',
                fontWeight: 700,
                color: '#f5f0e6',
                lineHeight: 1.05,
              }}>
                FIFA World Cup{' '}
                <span style={{
                  background: `linear-gradient(90deg, ${pastel(0)}, ${pastel(2)}, ${pastel(4)})`,
                  WebkitBackgroundClip: 'text',
                  backgroundClip: 'text',
                  color: 'transparent',
                }}>
                  {year}
                </span>
              </h1>
            </div>
          </div>

          {/* Stat chips — fixed size so long labels don't change the boxes */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', margin: '24px 0 28px' }}>
            {[
              ['48', 'teams'],
              ['12', 'groups'],
              ['104', 'matches'],
              ['3', 'hosts'],
              ['1', 'trophy'],
            ].map(([n, label], i) => (
              <div key={label} style={{
                background: pastel(i),
                borderRadius: '12px',
                padding: '10px 0',
                width: '108px',
                textAlign: 'center',
                boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
              }}>
                <span style={{ fontFamily: 'Georgia, serif', fontSize: '20px', fontWeight: 700, color: '#fff' }}>{n}</span>
                <span style={{ display: 'block', fontSize: '10px', color: 'rgba(255,255,255,0.85)', textTransform: 'uppercase', letterSpacing: '0.1em', marginTop: '2px' }}>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Pastel rainbow bottom border */}
        <div style={{ display: 'flex', height: '5px' }}>
          {PASTELS.map(c => <div key={c} style={{ flex: 1, background: c }} />)}
        </div>
      </div>

      <div className="container" style={{ padding: '34px 20px 60px' }}>

        {/* ── Today ── */}
        {todays.length > 0 && (
          <section style={{ marginBottom: '42px' }}>
            <SectionTitle color={pastel(0)}>Today at the World Cup</SectionTitle>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '10px' }}>
              {todays.map((m, i) => <MatchRow key={m.id} m={m} accent={pastel(i)} />)}
            </div>
          </section>
        )}

        {/* ── Knockout bracket ── */}
        {bracketStages.length > 0 && (
          <section style={{ marginBottom: '46px' }}>
            <SectionTitle color={pastel(4)}>Road to the final</SectionTitle>
            <div style={{ overflowX: 'auto', paddingBottom: '8px' }}>
              <div style={{ display: 'flex', gap: '18px', alignItems: 'stretch', minWidth: 'min-content' }}>
                {bracketStages.map((stage, si) => {
                  const stageMatches = bracket.get(stage.key)!
                    .sort((a, b) => new Date(a.kickoff_at).getTime() - new Date(b.kickoff_at).getTime())
                  const accent = pastel(si)
                  return (
                    <div key={stage.key} style={{ display: 'flex', flexDirection: 'column' }}>
                      <div style={{
                        fontSize: '11px', fontWeight: 800, color: '#16202c',
                        textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '10px',
                        textAlign: 'center', background: accent, borderRadius: '999px', padding: '3px 10px',
                      }}>
                        {stage.label}
                      </div>
                      <div style={{
                        display: 'flex', flexDirection: 'column', gap: '10px',
                        justifyContent: 'space-around', flex: 1,
                      }}>
                        {stageMatches.map(m => <BracketCard key={m.id} m={m} accent={accent} />)}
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
          <section style={{ marginBottom: '46px' }}>
            <SectionTitle color={pastel(3)}>Group stage</SectionTitle>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '16px' }}>
              {groupNames.map((name, gi) => {
                const accent = pastel(gi)
                return (
                  <div key={name} style={{
                    background: '#1c1c1c',
                    border: `1px solid ${accent}44`,
                    borderTop: `4px solid ${accent}`,
                    borderRadius: '10px',
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      padding: '10px 14px',
                      fontSize: '13px',
                      fontWeight: 800,
                      color: accent,
                      background: `${accent}14`,
                      letterSpacing: '0.04em',
                    }}>
                      {name}
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ color: '#6a665c', fontSize: '10px', textTransform: 'uppercase' }}>
                          <th style={{ textAlign: 'left', padding: '6px 14px', fontWeight: 600 }}>Team</th>
                          <th style={{ padding: '6px 4px', fontWeight: 600 }}>P</th>
                          <th style={{ padding: '6px 4px', fontWeight: 600 }}>GD</th>
                          <th style={{ padding: '6px 14px 6px 4px', fontWeight: 600 }}>Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groups.get(name)!.map((row, i) => (
                          <tr key={row.team_id} style={{
                            color: '#e6e0d4',
                            borderTop: '1px solid #242424',
                            background: i < 2 ? `${accent}0e` : 'transparent',
                          }}>
                            <td style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', minWidth: 0 }}>
                              <span style={{
                                display: 'inline-flex',
                                width: '17px', height: '17px',
                                alignItems: 'center', justifyContent: 'center',
                                borderRadius: '50%',
                                background: i < 2 ? accent : '#2a2a2a',
                                color: i < 2 ? '#16202c' : '#6a665c',
                                fontSize: '10px', fontWeight: 700,
                                marginRight: '9px',
                              }}>
                                {row.position}
                              </span>
                              <TeamCell team={row.team} />
                            </td>
                            <td style={{ textAlign: 'center', color: '#8a8478' }}>{row.played}</td>
                            <td style={{ textAlign: 'center', color: '#8a8478' }}>{row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}</td>
                            <td style={{ textAlign: 'center', padding: '8px 14px 8px 4px', fontWeight: 700, color: '#f5f0e6' }}>{row.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* ── Results + Fixtures ── */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '28px' }}>
          {recent.length > 0 && (
            <section>
              <SectionTitle color={pastel(6)}>Latest results</SectionTitle>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                {recent.map((m, i) => (
                  <div key={m.id}>
                    <div style={{ fontSize: '10px', color: '#6a665c', margin: '0 0 3px 2px' }}>
                      {m.round} · {fmtDate(m.kickoff_at)}
                    </div>
                    <MatchRow m={m} accent={pastel(i + 1)} />
                  </div>
                ))}
              </div>
            </section>
          )}
          {upcoming.length > 0 && (
            <section>
              <SectionTitle color={pastel(2)}>Coming up</SectionTitle>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
                {upcoming.map((m, i) => (
                  <div key={m.id}>
                    <div style={{ fontSize: '10px', color: '#6a665c', margin: '0 0 3px 2px' }}>
                      {m.round} · {fmtDate(m.kickoff_at)}
                    </div>
                    <MatchRow m={m} accent={pastel(i + 3)} />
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
