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

const POSITION_LABEL: Record<string, string> = {
  G: 'Goalkeeper', D: 'Defence', M: 'Midfield', F: 'Attack',
}
const POSITION_ORDER = ['G', 'D', 'M', 'F']

function PlayerRow({ p }: { p: LineupPlayer }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', padding: '4px 0' }}>
      <span style={{
        fontSize: '11px', color: '#6a6460', minWidth: '20px', textAlign: 'right',
        fontVariantNumeric: 'tabular-nums',
      }}>
        {p.jersey_number ?? '–'}
      </span>
      <span style={{ fontSize: '13px', color: '#ddd8cc' }}>{p.name}</span>
    </div>
  )
}

function SideColumn({ side }: { side: LineupSide }) {
  const byPosition: Record<string, LineupPlayer[]> = {}
  for (const p of side.players) {
    (byPosition[p.position] ??= []).push(p)
  }

  return (
    <div>
      <div style={{ marginBottom: '14px' }}>
        <div style={{ fontFamily: 'Georgia, serif', fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
          {side.team_name}
        </div>
        <div style={{ fontSize: '12px', color: '#c8782a', marginTop: '2px' }}>{side.formation}</div>
      </div>

      {POSITION_ORDER.filter(pos => byPosition[pos]?.length).map(pos => (
        <div key={pos} style={{ marginBottom: '12px' }}>
          <div style={{
            fontSize: '10px', color: '#525050', textTransform: 'uppercase',
            letterSpacing: '0.08em', marginBottom: '4px',
          }}>
            {POSITION_LABEL[pos] ?? pos}
          </div>
          {byPosition[pos].map((p, i) => <PlayerRow key={`${p.name}-${i}`} p={p} />)}
        </div>
      ))}

      {side.substitutes.length > 0 && (
        <div style={{ marginTop: '18px', paddingTop: '14px', borderTop: '1px solid #242424' }}>
          <div style={{
            fontSize: '10px', color: '#525050', textTransform: 'uppercase',
            letterSpacing: '0.08em', marginBottom: '4px',
          }}>
            Substitutes
          </div>
          {side.substitutes.map((p, i) => <PlayerRow key={`${p.name}-${i}`} p={p} />)}
        </div>
      )}
    </div>
  )
}

export default function MatchLineups({ data }: { data: LineupsData }) {
  if (data.lineup_status === 'unavailable' || !data.lineups?.home || !data.lineups?.away) {
    return (
      <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>
        No lineup data for this match.
      </div>
    )
  }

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
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '36px' }}>
        <SideColumn side={data.lineups.home} />
        <SideColumn side={data.lineups.away} />
      </div>
    </div>
  )
}
