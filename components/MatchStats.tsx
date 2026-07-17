// BSD /events/{id}/stats/ has no published schema, so parsing is defensive:
// we accept the common shapes (array of {name|key|type, home, away} rows,
// possibly nested under stats/statistics/groups) and the page hides the tab
// when nothing parses.

import SplitBar from './SplitBar'

export type StatRow = { label: string; home: number | string; away: number | string }

const TURKISH_LABELS: Record<string, string> = {
  'Ball possession': 'Topa sahip olma',
  'Expected goals': 'Beklenen gol',
  'Xg': 'Beklenen gol',
  'Total shots': 'Toplam şut',
  'Shots on target': 'İsabetli şut',
  'Shots off target': 'İsabetsiz şut',
  'Blocked shots': 'Engellenen şut',
  'Big chances': 'Net gol pozisyonu',
  'Big chances scored': 'Değerlendirilen net pozisyon',
  'Big chances missed': 'Kaçan net pozisyon',
  'Corner kicks': 'Korner',
  'Accurate passes': 'İsabetli pas',
  'Pass accuracy pct': 'Pas isabeti',
  'Fouls': 'Faul',
  'Yellow cards': 'Sarı kart',
  'Red cards': 'Kırmızı kart',
  'Offsides': 'Ofsayt',
  'Goalkeeper saves': 'Kaleci kurtarışı',
  'Tackles': 'Top kapma',
  'Clearances': 'Uzaklaştırma',
  'Interceptions': 'Araya girme',
  'Touches in opposition box': 'Rakip ceza sahasında dokunuş',
}

function translatedLabel(label: string, locale: 'en' | 'tr') {
  return locale === 'tr' ? (TURKISH_LABELS[label] ?? label) : label
}

function toLabel(key: string) {
  return key
    .replace(/[_-]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, c => c.toUpperCase())
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isPrimitive(v: unknown): v is number | string {
  return typeof v === 'number' || typeof v === 'string'
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowFrom(item: any): StatRow | null {
  if (!item || typeof item !== 'object') return null
  const label = item.name ?? item.label ?? item.key ?? item.type ?? item.stat
  const home = item.home ?? item.home_value ?? item.homeValue
  const away = item.away ?? item.away_value ?? item.awayValue
  if (label == null || !isPrimitive(home) || !isPrimitive(away)) return null
  return { label: toLabel(String(label)), home, away }
}

// Order mirrors what fans expect to see first; anything not listed is appended.
const PREFERRED_ORDER = [
  'ball_possession', 'expected_goals', 'xg', 'total_shots', 'shots_on_target',
  'shots_off_target', 'blocked_shots', 'big_chances', 'big_chances_scored',
  'big_chances_missed', 'corner_kicks', 'accurate_passes', 'pass_accuracy_pct',
  'fouls', 'yellow_cards', 'offsides', 'goalkeeper_saves', 'tackles',
]

// BSD shape: { home: { xg: .., ball_possession: .., ... }, away: { ... } }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowsFromSides(home: any, away: any): StatRow[] {
  if (!home || !away || typeof home !== 'object' || typeof away !== 'object') return []
  const keys = Object.keys(home).filter(k => isPrimitive(home[k]) && isPrimitive(away[k]))
  keys.sort((a, b) => {
    const ia = PREFERRED_ORDER.indexOf(a); const ib = PREFERRED_ORDER.indexOf(b)
    return (ia === -1 ? PREFERRED_ORDER.length : ia) - (ib === -1 ? PREFERRED_ORDER.length : ib)
  })
  return keys.map(k => ({ label: toLabel(k), home: home[k], away: away[k] }))
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseStats(stats: any): StatRow[] {
  if (!stats || typeof stats !== 'object' || stats.error) return []

  // BSD's actual shape: { home: {...}, away: {...} } (possibly nested under `stats`)
  const sides = rowsFromSides(stats.home, stats.away)
  if (sides.length > 0) return sides
  const nestedSides = rowsFromSides(stats.stats?.home, stats.stats?.away)
  if (nestedSides.length > 0) return nestedSides

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const candidates: any[] = []
  if (Array.isArray(stats)) candidates.push(stats)
  for (const key of ['stats', 'statistics', 'groups', 'periods', 'all']) {
    if (Array.isArray(stats[key])) candidates.push(stats[key])
  }

  for (const list of candidates) {
    const rows = list.map(rowFrom).filter(Boolean) as StatRow[]
    if (rows.length > 0) return rows

    // One level of nesting: groups of {name, items/stats: [...]}
    const nested: StatRow[] = []
    for (const group of list) {
      const inner = group?.items ?? group?.stats ?? group?.statistics
      if (Array.isArray(inner)) {
        for (const item of inner) {
          const row = rowFrom(item)
          if (row) nested.push(row)
        }
      }
    }
    if (nested.length > 0) return nested
  }

  // Flat object map: { possession: {home, away}, ... }
  const rows: StatRow[] = []
  for (const [key, value] of Object.entries(stats)) {
    const row = rowFrom({ name: key, ...(value as object) })
    if (row) rows.push(row)
  }
  return rows
}

function asNumber(v: number | string): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace('%', ''))
  return Number.isFinite(n) ? n : 0
}

export default function MatchStats({ rows, homeName, awayName, locale = 'en' }: {
  rows: StatRow[]
  homeName: string
  awayName: string
  locale?: 'en' | 'tr'
}) {
  return (
    <div>
      <div style={{
        display: 'grid', gridTemplateColumns: '1fr auto 1fr',
        marginBottom: '16px', fontSize: '12px', color: '#8a8278', fontWeight: 600,
      }}>
        <div>{homeName}</div>
        <div />
        <div style={{ textAlign: 'right' }}>{awayName}</div>
      </div>

      {rows.map(row => {
        const h = asNumber(row.home)
        const a = asNumber(row.away)
        const total = h + a
        const homePct = total > 0 ? (h / total) * 100 : 50
        return (
          <div key={row.label} style={{ marginBottom: '14px' }}>
            <div style={{
              display: 'grid', gridTemplateColumns: '1fr auto 1fr',
              fontSize: '13px', marginBottom: '5px',
            }}>
              <div style={{ color: '#ddd8cc', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{row.home}</div>
              <div style={{ color: '#6a6460', fontSize: '12px' }}>{translatedLabel(row.label, locale)}</div>
              <div style={{ textAlign: 'right', color: '#ddd8cc', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{row.away}</div>
            </div>
            <SplitBar segments={[
              { value: homePct, color: h >= a ? '#c8782a' : '#3a3a3a' },
              { value: 100 - homePct, color: a > h ? '#4a7abf' : '#3a3a3a' },
            ]} />
          </div>
        )
      })}
    </div>
  )
}
