// BSD /events/{id}/stats/ has no published schema, so parsing is defensive:
// we accept the common shapes (array of {name|key|type, home, away} rows,
// possibly nested under stats/statistics/groups) and the page hides the tab
// when nothing parses.

export type StatRow = { label: string; home: number | string; away: number | string }

function toLabel(key: string) {
  return key
    .replace(/[_-]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, c => c.toUpperCase())
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowFrom(item: any): StatRow | null {
  if (!item || typeof item !== 'object') return null
  const label = item.name ?? item.label ?? item.key ?? item.type ?? item.stat
  const home = item.home ?? item.home_value ?? item.homeValue
  const away = item.away ?? item.away_value ?? item.awayValue
  if (label == null || home == null || away == null) return null
  return { label: toLabel(String(label)), home, away }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseStats(stats: any): StatRow[] {
  if (!stats || typeof stats !== 'object' || stats.error) return []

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

export default function MatchStats({ rows, homeName, awayName }: {
  rows: StatRow[]
  homeName: string
  awayName: string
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
              <div style={{ color: '#6a6460', fontSize: '12px' }}>{row.label}</div>
              <div style={{ textAlign: 'right', color: '#ddd8cc', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{row.away}</div>
            </div>
            <div style={{ display: 'flex', height: '4px', borderRadius: '2px', overflow: 'hidden', gap: '2px' }}>
              <div style={{ width: `${homePct}%`, background: h >= a ? '#c8782a' : '#3a3a3a' }} />
              <div style={{ flex: 1, background: a > h ? '#4a7abf' : '#3a3a3a' }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
