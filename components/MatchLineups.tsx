import Link from 'next/link'
import { slugifyPlayerName } from '@/lib/slugify'

// Ambiguous names ("J. Martinez") exist once per team, so lineup links carry
// the team as a hint for the player page's slug resolver.
function playerHref(p: LineupPlayer, teamName: string) {
  return `/players/${slugifyPlayerName(p.name)}?team=${encodeURIComponent(teamName)}`
}

type LineupPlayer = {
  id: number | null
  name: string
  short_name: string
  position: string
  jersey_number: number | null
  ai_score: number | null
}

type LineupSide = {
  team_id: number | null
  team_name: string
  formation: string
  confidence: number | null
  players: LineupPlayer[]
  substitutes: LineupPlayer[]
}

export type LineupsData = {
  event_id: number
  lineup_status: 'unavailable' | 'predicted' | 'confirmed'
  beta: boolean
  lineups: { home: LineupSide | null; away: LineupSide | null } | null
  unavailable_players: { home: LineupPlayer[]; away: LineupPlayer[] } | null
  updated_at: string | null
}

// Per-player markers derived from the incidents feed (matched by player name,
// since lineup player ids are often null).
export type PlayerEvents = {
  goals: number
  ownGoals: number
  yellow: boolean
  red: boolean
  subbedOutMinute: number | null
  subbedInMinute: number | null
}

type Incident = {
  type: string
  minute: number
  player?: string
  is_home?: boolean
  card_type?: string
  goal_type?: string
  player_in?: string
  player_out?: string
}

export function buildPlayerEvents(incidents: Incident[] | undefined, isHome: boolean): Map<string, PlayerEvents> {
  const map = new Map<string, PlayerEvents>()
  const get = (name: string) => {
    let e = map.get(name)
    if (!e) {
      e = { goals: 0, ownGoals: 0, yellow: false, red: false, subbedOutMinute: null, subbedInMinute: null }
      map.set(name, e)
    }
    return e
  }

  for (const inc of incidents ?? []) {
    if (inc.minute < 0) continue
    if (inc.type === 'goal' && inc.player) {
      // Own goals count for the opposite side's scoreboard but belong to this player
      const ownGoal = inc.goal_type === 'own'
      const belongsToSide = ownGoal ? inc.is_home !== isHome : inc.is_home === isHome
      if (belongsToSide) {
        const e = get(inc.player)
        if (ownGoal) e.ownGoals++
        else e.goals++
      }
    } else if (inc.type === 'card' && inc.player && inc.is_home === isHome) {
      const e = get(inc.player)
      if (inc.card_type === 'red') e.red = true
      else e.yellow = true
    } else if (inc.type === 'substitution' && inc.is_home === isHome) {
      if (inc.player_out) get(inc.player_out).subbedOutMinute = inc.minute
      if (inc.player_in) get(inc.player_in).subbedInMinute = inc.minute
    }
  }
  return map
}

function eventsFor(p: LineupPlayer, events: Map<string, PlayerEvents> | null): PlayerEvents | null {
  if (!events) return null
  return events.get(p.name) ?? events.get(p.short_name) ?? null
}

function EventBadges({ e }: { e: PlayerEvents | null }) {
  if (!e) return null
  return (
    <span style={{ display: 'inline-flex', gap: '2px', alignItems: 'center' }}>
      {Array.from({ length: e.goals }).map((_, i) => (
        <span key={`g${i}`} style={{ fontSize: '11px' }}>⚽</span>
      ))}
      {Array.from({ length: e.ownGoals }).map((_, i) => (
        <span key={`og${i}`} title="Own goal" style={{ fontSize: '11px', filter: 'hue-rotate(140deg)' }}>⚽</span>
      ))}
      {e.red ? (
        <span style={{ display: 'inline-block', width: '8px', height: '11px', borderRadius: '1.5px', background: '#d23c32' }} />
      ) : e.yellow ? (
        <span style={{ display: 'inline-block', width: '8px', height: '11px', borderRadius: '1.5px', background: '#e0b73c' }} />
      ) : null}
      {e.subbedOutMinute != null && (
        <span style={{ fontSize: '10px', color: '#e86a5c', fontWeight: 700 }}>▼</span>
      )}
      {e.subbedInMinute != null && (
        <span style={{ fontSize: '10px', color: '#7fc56f', fontWeight: 700 }}>▲</span>
      )}
    </span>
  )
}

// Groups the XI into formation lines (GK + each formation segment), relying on
// the BSD player order: goalkeeper first, then defence through attack.
function formationLines(side: LineupSide): LineupPlayer[][] | null {
  const segments = side.formation.split('-').map(n => parseInt(n, 10))
  if (segments.some(Number.isNaN)) return null
  const counts = [1, ...segments]
  if (counts.reduce((s, n) => s + n, 0) !== side.players.length) return null

  const lines: LineupPlayer[][] = []
  let idx = 0
  for (const count of counts) {
    lines.push(side.players.slice(idx, idx + count))
    idx += count
  }
  return lines
}

function PlayerDot({ p, color, x, y, events, teamName }: {
  p: LineupPlayer; color: string; x: number; y: number
  events: Map<string, PlayerEvents> | null
  teamName: string
}) {
  const e = eventsFor(p, events)
  return (
    <div style={{
      position: 'absolute',
      left: `${x}%`,
      top: `${y}%`,
      transform: 'translate(-50%, -50%)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '3px',
      width: '90px',
    }}>
      <div style={{
        width: '30px', height: '30px', borderRadius: '50%',
        background: color, border: '2px solid rgba(255,255,255,0.85)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '12px', fontWeight: 700, color: '#fff',
        boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
      }}>
        {p.jersey_number ?? ''}
      </div>
      <Link href={playerHref(p, teamName)} style={{
        fontSize: '10px', fontWeight: 600, color: '#fff', textAlign: 'center',
        lineHeight: 1.2, textShadow: '0 1px 3px rgba(0,0,0,0.8)',
        maxWidth: '90px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        textDecoration: 'none',
      }}>
        {p.short_name || p.name}
      </Link>
      {e && <EventBadges e={e} />}
    </div>
  )
}

function SideDots({ side, color, mirrored, events }: {
  side: LineupSide; color: string; mirrored: boolean
  events: Map<string, PlayerEvents> | null
}) {
  const lines = formationLines(side)
  if (!lines) return null

  return (
    <>
      {lines.map((line, li) => {
        // GK hugs the goal line; outfield lines spread toward the halfway line
        const depth = lines.length > 1 ? (li / (lines.length - 1)) * 0.82 + 0.06 : 0.5
        const x = mirrored ? 100 - depth * 50 : depth * 50
        return line.map((p, pi) => {
          const y = ((pi + 1) / (line.length + 1)) * 100
          return <PlayerDot key={`${li}-${pi}`} p={p} color={color} x={x} y={mirrored ? y : 100 - y} events={events} teamName={side.team_name} />
        })
      })}
    </>
  )
}

function Pitch({ home, away, homeEvents, awayEvents }: {
  home: LineupSide; away: LineupSide
  homeEvents: Map<string, PlayerEvents> | null
  awayEvents: Map<string, PlayerEvents> | null
}) {
  const line = 'rgba(255,255,255,0.35)'
  return (
    <div style={{
      position: 'relative',
      width: '100%',
      aspectRatio: '16 / 10',
      background: 'linear-gradient(90deg, #3e7d3a 0%, #468743 25%, #3e7d3a 50%, #468743 75%, #3e7d3a 100%)',
      borderRadius: '8px',
      border: '1px solid #2a5228',
      overflow: 'hidden',
    }}>
      {/* pitch markings */}
      <div style={{ position: 'absolute', inset: '3%', border: `2px solid ${line}` }} />
      <div style={{ position: 'absolute', left: '50%', top: '3%', bottom: '3%', width: '2px', background: line }} />
      <div style={{
        position: 'absolute', left: '50%', top: '50%', width: '16%', aspectRatio: '1',
        border: `2px solid ${line}`, borderRadius: '50%', transform: 'translate(-50%, -50%)',
      }} />
      {/* penalty boxes */}
      <div style={{ position: 'absolute', left: '3%', top: '26%', bottom: '26%', width: '13%', border: `2px solid ${line}`, borderLeft: 'none' }} />
      <div style={{ position: 'absolute', right: '3%', top: '26%', bottom: '26%', width: '13%', border: `2px solid ${line}`, borderRight: 'none' }} />
      <div style={{ position: 'absolute', left: '3%', top: '38%', bottom: '38%', width: '5%', border: `2px solid ${line}`, borderLeft: 'none' }} />
      <div style={{ position: 'absolute', right: '3%', top: '38%', bottom: '38%', width: '5%', border: `2px solid ${line}`, borderRight: 'none' }} />

      <SideDots side={home} color="#2563ad" mirrored={false} events={homeEvents} />
      <SideDots side={away} color="#1f8a4c" mirrored={true} events={awayEvents} />
    </div>
  )
}

function PlayerRow({ p, events, teamName }: { p: LineupPlayer; events: Map<string, PlayerEvents> | null; teamName: string }) {
  const e = eventsFor(p, events)
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', padding: '4px 0' }}>
      <span style={{
        fontSize: '11px', color: '#6a6460', minWidth: '20px', textAlign: 'right',
        fontVariantNumeric: 'tabular-nums',
      }}>
        {p.jersey_number ?? '–'}
      </span>
      <Link href={playerHref(p, teamName)} style={{ fontSize: '13px', color: '#ddd8cc', textDecoration: 'none' }}>
        {p.name}
      </Link>
      {e && <EventBadges e={e} />}
      {e?.subbedInMinute != null && (
        <span style={{ fontSize: '11px', color: '#6a6460' }}>{e.subbedInMinute}&apos;</span>
      )}
    </div>
  )
}

function SideList({ side, showXI, events }: {
  side: LineupSide; showXI: boolean
  events: Map<string, PlayerEvents> | null
}) {
  return (
    <div>
      <div style={{ marginBottom: '12px' }}>
        <div style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
          {side.team_name}
        </div>
        <div style={{ fontSize: '12px', color: '#c8782a', marginTop: '2px' }}>{side.formation}</div>
      </div>

      {showXI && (
        <div style={{ marginBottom: '14px' }}>
          <div style={{
            fontSize: '10px', color: '#525050', textTransform: 'uppercase',
            letterSpacing: '0.08em', marginBottom: '4px',
          }}>
            Starting XI
          </div>
          {side.players.map((p, i) => <PlayerRow key={`${p.name}-${i}`} p={p} events={events} teamName={side.team_name} />)}
        </div>
      )}

      {side.substitutes.length > 0 && (
        <div>
          <div style={{
            fontSize: '10px', color: '#525050', textTransform: 'uppercase',
            letterSpacing: '0.08em', marginBottom: '4px',
          }}>
            Substitutes
          </div>
          {side.substitutes.map((p, i) => <PlayerRow key={`${p.name}-${i}`} p={p} events={events} teamName={side.team_name} />)}
        </div>
      )}
    </div>
  )
}

export default function MatchLineups({ data, incidents }: { data: LineupsData; incidents?: Incident[] }) {
  if (data.lineup_status === 'unavailable' || !data.lineups?.home || !data.lineups?.away) {
    return (
      <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>
        No lineup data for this match.
      </div>
    )
  }

  const { home, away } = data.lineups
  const pitchReady = formationLines(home) && formationLines(away)
  const homeEvents = incidents?.length ? buildPlayerEvents(incidents, true) : null
  const awayEvents = incidents?.length ? buildPlayerEvents(incidents, false) : null

  return (
    <div>
      {data.lineup_status === 'predicted' && (
        <div style={{
          display: 'inline-block', marginBottom: '20px',
          background: '#241c10', border: '1px solid #4a3a1a', borderRadius: '4px',
          padding: '4px 10px', fontSize: '11px', color: '#c8a040',
          textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700,
        }}>
          Predicted lineup
        </div>
      )}

      {pitchReady && (
        <>
          {/* formation header above the pitch */}
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            marginBottom: '10px',
          }}>
            <div style={{ fontSize: '13px', color: '#ddd8cc', fontWeight: 600 }}>
              <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: '#2563ad', marginRight: '7px' }} />
              {home.team_name} · <span style={{ color: '#c8782a' }}>{home.formation}</span>
            </div>
            <div style={{ fontSize: '13px', color: '#ddd8cc', fontWeight: 600 }}>
              <span style={{ color: '#c8782a' }}>{away.formation}</span> · {away.team_name}
              <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: '#1f8a4c', marginLeft: '7px' }} />
            </div>
          </div>
          <div style={{ marginBottom: '28px' }}>
            <Pitch home={home} away={away} homeEvents={homeEvents} awayEvents={awayEvents} />
          </div>
        </>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '36px' }}>
        <SideList side={home} showXI={!pitchReady} events={homeEvents} />
        <SideList side={away} showXI={!pitchReady} events={awayEvents} />
      </div>
    </div>
  )
}
