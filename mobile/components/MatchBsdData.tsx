// Stats / Lineups / Timeline tabs fed by the bsd_match_data table.
// Mirrors the web components (MatchStats/MatchLineups/MatchTimeline) with
// React Native primitives.
import { useState } from 'react'
import { View, Text, Pressable, StyleSheet } from 'react-native'
import { colors, radius, spacing } from '../constants/theme'

// ── Types ────────────────────────────────────────────────────

type LineupPlayer = {
  id: number | null
  name: string
  short_name: string
  position: string
  jersey_number: number | null
}

type LineupSide = {
  team_name: string
  formation: string
  players: LineupPlayer[]
  substitutes: LineupPlayer[]
}

export type LineupsData = {
  lineup_status: 'unavailable' | 'predicted' | 'confirmed'
  lineups: { home: LineupSide | null; away: LineupSide | null } | null
}

type Incident = {
  type: string
  minute: number
  added_time?: number | null
  is_home?: boolean
  player?: string
  assist?: string
  goal_type?: string
  home_score?: number
  away_score?: number
  card_type?: string
  player_in?: string
  player_out?: string
  text?: string
  decision?: string
  confirmed?: boolean
}

export type IncidentsData = { incidents: Incident[] }

export type BsdMatchData = {
  lineups: LineupsData | { error?: string } | null
  incidents: IncidentsData | { error?: string } | null
  stats: unknown
}

// ── Stats parsing (same shape handling as web) ───────────────

type StatRow = { label: string; home: number | string; away: number | string }

function toLabel(key: string) {
  return key
    .replace(/[_-]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase())
}

function isPrimitive(v: unknown): v is number | string {
  return typeof v === 'number' || typeof v === 'string'
}

const PREFERRED_ORDER = [
  'ball_possession', 'expected_goals', 'xg', 'total_shots', 'shots_on_target',
  'shots_off_target', 'blocked_shots', 'big_chances', 'big_chances_scored',
  'big_chances_missed', 'corner_kicks', 'accurate_passes', 'pass_accuracy_pct',
  'fouls', 'yellow_cards', 'offsides', 'goalkeeper_saves', 'tackles',
]

export function parseStats(stats: unknown): StatRow[] {
  if (!stats || typeof stats !== 'object' || (stats as { error?: string }).error) return []
  const s = stats as Record<string, unknown>
  const home = (s.home ?? (s.stats as Record<string, unknown> | undefined)?.home) as Record<string, unknown> | undefined
  const away = (s.away ?? (s.stats as Record<string, unknown> | undefined)?.away) as Record<string, unknown> | undefined
  if (!home || !away || typeof home !== 'object' || typeof away !== 'object') return []

  const keys = Object.keys(home).filter((k) => isPrimitive(home[k]) && isPrimitive(away[k]))
  keys.sort((a, b) => {
    const ia = PREFERRED_ORDER.indexOf(a); const ib = PREFERRED_ORDER.indexOf(b)
    return (ia === -1 ? PREFERRED_ORDER.length : ia) - (ib === -1 ? PREFERRED_ORDER.length : ib)
  })
  return keys.map((k) => ({ label: toLabel(k), home: home[k] as number | string, away: away[k] as number | string }))
}

function asNumber(v: number | string): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace('%', ''))
  return Number.isFinite(n) ? n : 0
}

// ── Player event badges from incidents ───────────────────────

type PlayerEvents = {
  goals: number
  ownGoals: number
  yellow: boolean
  red: boolean
  subbedOut: boolean
  subbedInMinute: number | null
}

function buildPlayerEvents(incidents: Incident[] | undefined, isHome: boolean): Map<string, PlayerEvents> {
  const map = new Map<string, PlayerEvents>()
  const get = (name: string) => {
    let e = map.get(name)
    if (!e) {
      e = { goals: 0, ownGoals: 0, yellow: false, red: false, subbedOut: false, subbedInMinute: null }
      map.set(name, e)
    }
    return e
  }
  for (const inc of incidents ?? []) {
    if (inc.minute < 0) continue
    if (inc.type === 'goal' && inc.player) {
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
      if (inc.player_out) get(inc.player_out).subbedOut = true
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
    <View style={styles.badgeRow}>
      {Array.from({ length: e.goals + e.ownGoals }).map((_, i) => (
        <Text key={`g${i}`} style={{ fontSize: 9 }}>⚽</Text>
      ))}
      {(e.red || e.yellow) && (
        <View style={[styles.cardBadge, { backgroundColor: e.red ? '#d23c32' : '#e0b73c' }]} />
      )}
      {e.subbedOut && <Text style={styles.subOut}>▼</Text>}
      {e.subbedInMinute != null && <Text style={styles.subIn}>▲</Text>}
    </View>
  )
}

// ── Stats view ───────────────────────────────────────────────

function StatsView({ rows, homeName, awayName }: { rows: StatRow[]; homeName: string; awayName: string }) {
  return (
    <View>
      <View style={styles.statsHeader}>
        <Text style={styles.statsHeaderText}>{homeName}</Text>
        <Text style={[styles.statsHeaderText, { textAlign: 'right' }]}>{awayName}</Text>
      </View>
      {rows.map((row) => {
        const h = asNumber(row.home)
        const a = asNumber(row.away)
        const total = h + a
        const homePct = total > 0 ? (h / total) * 100 : 50
        return (
          <View key={row.label} style={{ marginBottom: spacing.md }}>
            <View style={styles.statLabelRow}>
              <Text style={styles.statValue}>{String(row.home)}</Text>
              <Text style={styles.statLabel}>{row.label}</Text>
              <Text style={[styles.statValue, { textAlign: 'right' }]}>{String(row.away)}</Text>
            </View>
            <View style={styles.statBar}>
              <View style={{ width: `${homePct}%`, backgroundColor: h >= a ? colors.orange : colors.borderLight }} />
              <View style={{ flex: 1, backgroundColor: a > h ? colors.blue : colors.borderLight, marginLeft: 2 }} />
            </View>
          </View>
        )
      })}
    </View>
  )
}

// ── Lineups view (pitch) ─────────────────────────────────────

function formationLines(side: LineupSide): LineupPlayer[][] | null {
  const segments = side.formation.split('-').map((n) => parseInt(n, 10))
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

const DOT_W = 64

function PlayerDot({ p, color, x, y, events }: {
  p: LineupPlayer; color: string; x: number; y: number
  events: Map<string, PlayerEvents> | null
}) {
  const e = eventsFor(p, events)
  return (
    <View style={[styles.dotWrap, { left: `${x}%`, top: `${y}%` }]}>
      <View style={[styles.dot, { backgroundColor: color }]}>
        <Text style={styles.dotNumber}>{p.jersey_number ?? ''}</Text>
      </View>
      <Text style={styles.dotName} numberOfLines={1}>{p.short_name || p.name}</Text>
      {e && <EventBadges e={e} />}
    </View>
  )
}

function Pitch({ home, away, homeEvents, awayEvents }: {
  home: LineupSide; away: LineupSide
  homeEvents: Map<string, PlayerEvents> | null
  awayEvents: Map<string, PlayerEvents> | null
}) {
  const renderSide = (side: LineupSide, mirrored: boolean, color: string, events: Map<string, PlayerEvents> | null) => {
    const lines = formationLines(side)
    if (!lines) return null
    return lines.flatMap((line, li) => {
      const depth = lines.length > 1 ? (li / (lines.length - 1)) * 0.82 + 0.06 : 0.5
      const x = mirrored ? 100 - depth * 50 : depth * 50
      return line.map((p, pi) => {
        const y = ((pi + 1) / (line.length + 1)) * 100
        return (
          <PlayerDot
            key={`${mirrored ? 'a' : 'h'}-${li}-${pi}`}
            p={p} color={color} x={x} y={mirrored ? y : 100 - y} events={events}
          />
        )
      })
    })
  }

  return (
    <View style={styles.pitch}>
      <View style={styles.pitchBorder} />
      <View style={styles.halfwayLine} />
      <View style={styles.centerCircle} />
      <View style={[styles.penaltyBox, { left: '3%' }]} />
      <View style={[styles.penaltyBox, { right: '3%' }]} />
      {renderSide(home, false, '#2563ad', homeEvents)}
      {renderSide(away, true, '#1f8a4c', awayEvents)}
    </View>
  )
}

function PlayerListRow({ p, events }: { p: LineupPlayer; events: Map<string, PlayerEvents> | null }) {
  const e = eventsFor(p, events)
  return (
    <View style={styles.playerRow}>
      <Text style={styles.playerNumber}>{p.jersey_number ?? '–'}</Text>
      <Text style={styles.playerName} numberOfLines={1}>{p.name}</Text>
      {e && <EventBadges e={e} />}
      {e?.subbedInMinute != null && <Text style={styles.subMinute}>{e.subbedInMinute}&apos;</Text>}
    </View>
  )
}

function LineupsView({ data, incidents }: { data: LineupsData; incidents?: Incident[] }) {
  const home = data.lineups?.home
  const away = data.lineups?.away
  if (data.lineup_status === 'unavailable' || !home || !away) {
    return <Text style={styles.emptyText}>No lineup data for this match.</Text>
  }

  const pitchReady = formationLines(home) && formationLines(away)
  const homeEvents = incidents?.length ? buildPlayerEvents(incidents, true) : null
  const awayEvents = incidents?.length ? buildPlayerEvents(incidents, false) : null

  return (
    <View>
      {data.lineup_status === 'predicted' && (
        <View style={styles.predictedBadge}>
          <Text style={styles.predictedBadgeText}>PREDICTED LINEUP</Text>
        </View>
      )}

      {pitchReady ? (
        <>
          <View style={styles.formationHeader}>
            <Text style={styles.formationText}>
              <Text style={{ color: '#2563ad' }}>●</Text> {home.team_name} · <Text style={{ color: colors.orange }}>{home.formation}</Text>
            </Text>
            <Text style={styles.formationText}>
              <Text style={{ color: colors.orange }}>{away.formation}</Text> · {away.team_name} <Text style={{ color: '#1f8a4c' }}>●</Text>
            </Text>
          </View>
          <Pitch home={home} away={away} homeEvents={homeEvents} awayEvents={awayEvents} />
        </>
      ) : (
        <View style={styles.listColumns}>
          {[home, away].map((side, i) => (
            <View key={i} style={{ flex: 1 }}>
              <Text style={styles.sideName}>{side.team_name}</Text>
              <Text style={styles.sideFormation}>{side.formation}</Text>
              {side.players.map((p, pi) => (
                <PlayerListRow key={pi} p={p} events={i === 0 ? homeEvents : awayEvents} />
              ))}
            </View>
          ))}
        </View>
      )}

      <View style={[styles.listColumns, { marginTop: spacing.lg }]}>
        {[home, away].map((side, i) => (
          <View key={i} style={{ flex: 1 }}>
            <Text style={styles.subsLabel}>SUBSTITUTES</Text>
            {side.substitutes.map((p, pi) => (
              <PlayerListRow key={pi} p={p} events={i === 0 ? homeEvents : awayEvents} />
            ))}
          </View>
        ))}
      </View>
    </View>
  )
}

// ── Timeline view ────────────────────────────────────────────

function minuteLabel(inc: Incident) {
  if (inc.minute < 0) return ''
  return inc.added_time ? `${inc.minute}+${inc.added_time}'` : `${inc.minute}'`
}

function TimelineView({ data }: { data: IncidentsData }) {
  const incidents = (data.incidents ?? []).filter(
    (i) => ['period', 'goal', 'card', 'substitution', 'varDecision'].includes(i.type) && i.minute >= 0
  )
  if (incidents.length === 0) {
    return <Text style={styles.emptyText}>No timeline data for this match.</Text>
  }

  return (
    <View>
      {incidents.map((inc, i) => {
        if (inc.type === 'period') {
          return (
            <View key={i} style={styles.periodRow}>
              <View style={styles.periodLine} />
              <Text style={styles.periodText}>
                {inc.text}{inc.home_score != null ? ` · ${inc.home_score}–${inc.away_score}` : ''}
              </Text>
              <View style={styles.periodLine} />
            </View>
          )
        }

        let body: React.ReactNode = null
        if (inc.type === 'goal') {
          body = (
            <Text style={styles.incidentText} numberOfLines={2}>
              ⚽ <Text style={{ color: colors.text, fontWeight: '600' }}>{inc.player}</Text>
              {inc.assist ? <Text style={{ color: colors.textFaint }}> ({inc.assist})</Text> : null}
              {inc.goal_type === 'penalty' ? <Text style={{ color: colors.gold }}> (pen)</Text> : null}
              {inc.goal_type === 'own' ? <Text style={{ color: colors.red }}> (og)</Text> : null}
              {inc.home_score != null ? (
                <Text style={{ color: colors.orange, fontWeight: '700' }}>  {inc.home_score}–{inc.away_score}</Text>
              ) : null}
            </Text>
          )
        } else if (inc.type === 'card') {
          body = (
            <View style={styles.inlineRow}>
              <View style={[styles.cardBadge, { backgroundColor: inc.card_type === 'red' ? '#d23c32' : '#e0b73c' }]} />
              <Text style={styles.incidentText} numberOfLines={1}> {inc.player}</Text>
            </View>
          )
        } else if (inc.type === 'substitution') {
          body = (
            <Text style={styles.incidentText} numberOfLines={2}>
              <Text style={{ color: '#7fc56f' }}>▲ {inc.player_in}</Text>
              <Text style={{ color: colors.textFaint }}> · </Text>
              <Text style={{ color: '#e86a5c' }}>▼ {inc.player_out}</Text>
            </Text>
          )
        } else if (inc.type === 'varDecision') {
          body = (
            <Text style={styles.incidentText} numberOfLines={2}>
              <Text style={{ color: colors.blue, fontWeight: '700' }}>VAR</Text> {inc.player} — {inc.decision}
              {inc.confirmed === false ? ' (overturned)' : ''}
            </Text>
          )
        } else {
          return null
        }

        const isHome = !!inc.is_home
        return (
          <View key={i} style={styles.incidentRow}>
            <View style={[styles.incidentSide, { alignItems: 'flex-end' }]}>{isHome ? body : null}</View>
            <Text style={styles.incidentMinute}>{minuteLabel(inc)}</Text>
            <View style={styles.incidentSide}>{!isHome ? body : null}</View>
          </View>
        )
      })}
    </View>
  )
}

// ── Main tabbed component ────────────────────────────────────

export default function MatchBsdData({ data, homeName, awayName }: {
  data: BsdMatchData
  homeName: string
  awayName: string
}) {
  const lineupsData =
    data.lineups && !(data.lineups as { error?: string }).error
      ? (data.lineups as LineupsData)
      : null
  const incidentsData =
    data.incidents && !(data.incidents as { error?: string }).error
      ? (data.incidents as IncidentsData)
      : null
  const statRows = parseStats(data.stats)

  const tabs: { key: string; label: string }[] = []
  if (statRows.length > 0) tabs.push({ key: 'stats', label: 'Stats' })
  if (lineupsData && lineupsData.lineup_status !== 'unavailable') tabs.push({ key: 'lineups', label: 'Lineups' })
  if (incidentsData?.incidents?.length) tabs.push({ key: 'timeline', label: 'Timeline' })

  const [active, setActive] = useState(tabs[0]?.key ?? '')

  if (tabs.length === 0) return null

  return (
    <View style={styles.container}>
      <View style={styles.tabBar}>
        {tabs.map((t) => (
          <Pressable
            key={t.key}
            style={[styles.tab, active === t.key && styles.tabActive]}
            onPress={() => setActive(t.key)}
          >
            <Text style={[styles.tabText, active === t.key && styles.tabTextActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {active === 'stats' && statRows.length > 0 && (
        <StatsView rows={statRows} homeName={homeName} awayName={awayName} />
      )}
      {active === 'lineups' && lineupsData && (
        <LineupsView data={lineupsData} incidents={incidentsData?.incidents} />
      )}
      {active === 'timeline' && incidentsData && <TimelineView data={incidentsData} />}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: spacing.lg,
  },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  tabActive: { borderBottomColor: colors.orange },
  tabText: { color: colors.textSub, fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: colors.text },
  emptyText: { color: colors.textFaint, fontSize: 13, fontStyle: 'italic' },

  // stats
  statsHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.md },
  statsHeaderText: { color: colors.textSub, fontSize: 12, fontWeight: '600', flex: 1 },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  statValue: { color: colors.text, fontSize: 13, fontWeight: '600', width: 60 },
  statLabel: { color: colors.textFaint, fontSize: 12, flex: 1, textAlign: 'center' },
  statBar: { flexDirection: 'row', height: 4, borderRadius: 2, overflow: 'hidden' },

  // lineups
  predictedBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#241c10',
    borderWidth: 1,
    borderColor: '#4a3a1a',
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: spacing.md,
  },
  predictedBadgeText: { color: colors.gold, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  formationHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  formationText: { color: colors.text, fontSize: 11, fontWeight: '600', flexShrink: 1 },
  pitch: {
    width: '100%',
    aspectRatio: 16 / 11,
    backgroundColor: '#3e7d3a',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#2a5228',
    overflow: 'hidden',
  },
  pitchBorder: {
    position: 'absolute', top: '3%', bottom: '3%', left: '3%', right: '3%',
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)',
  },
  halfwayLine: {
    position: 'absolute', left: '50%', top: '3%', bottom: '3%', width: 1.5,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  centerCircle: {
    position: 'absolute', left: '50%', top: '50%', width: 56, height: 56,
    marginLeft: -28, marginTop: -28, borderRadius: 28,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)',
  },
  penaltyBox: {
    position: 'absolute', top: '28%', bottom: '28%', width: '12%',
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)',
  },
  dotWrap: {
    position: 'absolute',
    width: DOT_W,
    marginLeft: -DOT_W / 2,
    marginTop: -16,
    alignItems: 'center',
  },
  dot: {
    width: 24, height: 24, borderRadius: 12,
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center', justifyContent: 'center',
  },
  dotNumber: { color: '#fff', fontSize: 10, fontWeight: '700' },
  dotName: {
    color: '#fff', fontSize: 8, fontWeight: '600', marginTop: 2,
    textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3, maxWidth: DOT_W,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 1 },
  cardBadge: { width: 7, height: 10, borderRadius: 1.5 },
  subOut: { color: '#e86a5c', fontSize: 8, fontWeight: '700' },
  subIn: { color: '#7fc56f', fontSize: 8, fontWeight: '700' },
  listColumns: { flexDirection: 'row', gap: spacing.lg },
  sideName: { color: colors.text, fontSize: 13, fontWeight: '700' },
  sideFormation: { color: colors.orange, fontSize: 11, marginBottom: spacing.sm },
  subsLabel: { color: colors.textFaint, fontSize: 9, fontWeight: '700', letterSpacing: 0.8, marginBottom: 4 },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 3 },
  playerNumber: { color: colors.textFaint, fontSize: 10, width: 18, textAlign: 'right' },
  playerName: { color: colors.text, fontSize: 12, flexShrink: 1 },
  subMinute: { color: colors.textFaint, fontSize: 10 },

  // timeline
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: spacing.sm },
  periodLine: { flex: 1, height: 1, backgroundColor: colors.border },
  periodText: { color: colors.textSub, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  incidentRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  incidentSide: { flex: 1 },
  incidentMinute: {
    color: colors.textFaint, fontSize: 11, fontWeight: '600',
    width: 44, textAlign: 'center',
  },
  incidentText: { color: colors.textSub, fontSize: 12 },
  inlineRow: { flexDirection: 'row', alignItems: 'center' },
})
