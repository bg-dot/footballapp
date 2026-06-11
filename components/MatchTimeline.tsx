type Incident = {
  type: 'period' | 'goal' | 'card' | 'substitution' | 'injuryTime' | 'varDecision' | string
  minute: number
  added_time?: number | null
  is_home?: boolean
  // goal
  player?: string
  assist?: string
  goal_type?: string
  home_score?: number
  away_score?: number
  // card
  card_type?: 'yellow' | 'red' | string
  // substitution
  player_in?: string
  player_out?: string
  // period
  text?: string
  // varDecision
  decision?: string
  confirmed?: boolean
}

export type IncidentsData = {
  event_id: number
  incidents: Incident[]
}

function minuteLabel(inc: Incident) {
  if (inc.minute < 0) return ''
  return inc.added_time ? `${inc.minute}+${inc.added_time}'` : `${inc.minute}'`
}

function GoalIcon() {
  return <span style={{ fontSize: '14px' }}>⚽</span>
}

function CardIcon({ color }: { color: string }) {
  return (
    <span style={{
      display: 'inline-block', width: '10px', height: '14px', borderRadius: '2px',
      background: color === 'red' ? '#c84038' : '#c8a040', verticalAlign: 'middle',
    }} />
  )
}

function SubIcon() {
  return <span style={{ fontSize: '12px', color: '#6a9460' }}>⇄</span>
}

function IncidentRow({ inc }: { inc: Incident }) {
  const isHome = !!inc.is_home

  let icon: React.ReactNode = null
  let body: React.ReactNode = null

  if (inc.type === 'goal') {
    icon = <GoalIcon />
    body = (
      <span>
        <span style={{ color: '#eee8dc', fontWeight: 600 }}>{inc.player}</span>
        {inc.assist && <span style={{ color: '#6a6460' }}> (assist: {inc.assist})</span>}
        {inc.goal_type === 'penalty' && <span style={{ color: '#c8a040' }}> (pen)</span>}
        {inc.goal_type === 'own' && <span style={{ color: '#c84038' }}> (og)</span>}
        {inc.home_score != null && (
          <span style={{ color: '#c8782a', marginLeft: '8px', fontWeight: 700 }}>
            {inc.home_score}–{inc.away_score}
          </span>
        )}
      </span>
    )
  } else if (inc.type === 'card') {
    icon = <CardIcon color={inc.card_type ?? 'yellow'} />
    body = <span style={{ color: '#ddd8cc' }}>{inc.player}</span>
  } else if (inc.type === 'substitution') {
    icon = <SubIcon />
    body = (
      <span>
        <span style={{ color: '#8aa478' }}>↑ {inc.player_in}</span>
        <span style={{ color: '#6a6460' }}> · </span>
        <span style={{ color: '#a07068' }}>↓ {inc.player_out}</span>
      </span>
    )
  } else if (inc.type === 'varDecision') {
    icon = <span style={{ fontSize: '10px', fontWeight: 700, color: '#7a8ab0', border: '1px solid #3a4460', borderRadius: '3px', padding: '1px 4px' }}>VAR</span>
    body = (
      <span style={{ color: '#a09888' }}>
        {inc.player} — {inc.decision}{inc.confirmed === false ? ' (overturned)' : ''}
      </span>
    )
  } else {
    return null
  }

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: '1fr 64px 1fr',
      alignItems: 'center',
      padding: '7px 0',
      fontSize: '13px',
    }}>
      <div style={{ textAlign: 'right', paddingRight: '4px' }}>
        {isHome && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', flexDirection: 'row-reverse' }}>{icon}{body}</span>}
      </div>
      <div style={{
        textAlign: 'center', fontSize: '12px', color: '#6a6460',
        fontVariantNumeric: 'tabular-nums', fontWeight: 600,
      }}>
        {minuteLabel(inc)}
      </div>
      <div style={{ paddingLeft: '4px' }}>
        {!isHome && <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>{icon}{body}</span>}
      </div>
    </div>
  )
}

function PeriodDivider({ inc }: { inc: Incident }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '12px',
      margin: '10px 0',
    }}>
      <div style={{ flex: 1, height: '1px', background: '#242424' }} />
      <div style={{ fontSize: '11px', color: '#8a8278', fontWeight: 700, letterSpacing: '0.08em' }}>
        {inc.text}{inc.home_score != null ? ` · ${inc.home_score}–${inc.away_score}` : ''}
      </div>
      <div style={{ flex: 1, height: '1px', background: '#242424' }} />
    </div>
  )
}

export default function MatchTimeline({ data }: { data: IncidentsData }) {
  const incidents = (data.incidents ?? []).filter(i =>
    ['period', 'goal', 'card', 'substitution', 'varDecision'].includes(i.type) && i.minute >= 0
  )

  if (incidents.length === 0) {
    return (
      <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>
        No timeline data for this match.
      </div>
    )
  }

  // API returns newest-first; show kickoff-to-fulltime reading top-down as FT-first
  // (newest at top), which matches live-score conventions.
  return (
    <div>
      {incidents.map((inc, i) =>
        inc.type === 'period'
          ? <PeriodDivider key={i} inc={inc} />
          : <IncidentRow key={i} inc={inc} />
      )}
    </div>
  )
}
