'use client'
import { useRouter } from 'next/navigation'

export interface Competition {
  id: string
  name: string
  slug: string
}

interface Props {
  competitions: Competition[]
  currentStatus: string
  currentCompetition: string
  currentSeason: string
  currentRound: string
}

const STATUSES: { value: string; labelKey: keyof Omit<FilterLabels, 'allCompetitions'> }[] = [
  { value: '', labelKey: 'filterAll' },
  { value: 'finished', labelKey: 'filterFinished' },
  { value: 'live', labelKey: 'filterLive' },
  { value: 'upcoming', labelKey: 'filterUpcoming' },
]

export type FilterLabels = {
  filterAll: string
  filterFinished: string
  filterLive: string
  filterUpcoming: string
  allCompetitions: string
}

export default function MatchFilters({ competitions, currentStatus, currentCompetition, currentSeason, currentRound, labels }: Props & { labels: FilterLabels }) {
  const router = useRouter()

  function navigate(status: string, competition: string, preserveRound = false) {
    const params = new URLSearchParams()
    if (status) params.set('status', status)
    if (competition) params.set('competition', competition)
    // preserve season/round only when changing status within same competition
    if (preserveRound && competition === currentCompetition) {
      if (currentSeason) params.set('season', currentSeason)
      if (currentRound) params.set('round', currentRound)
    }
    const qs = params.toString()
    router.push(`/matches${qs ? '?' + qs : ''}`)
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '16px', flexWrap: 'wrap' }}>
      {STATUSES.map(({ value, labelKey }) => (
        <button
          key={value}
          onClick={() => navigate(value, currentCompetition, true)}
          className={value === currentStatus ? 'filter-tab filter-tab-active' : 'filter-tab'}
        >
          {labels[labelKey]}
        </button>
      ))}

      <div style={{ width: '1px', height: '18px', background: 'var(--border)', margin: '0 4px' }} />

      <select
        value={currentCompetition}
        onChange={e => navigate(currentStatus, e.target.value)}
        style={{
          background: 'var(--bg2)',
          border: '1px solid var(--border2)',
          borderRadius: '3px',
          color: currentCompetition ? 'var(--text)' : 'var(--text2)',
          fontSize: '13px',
          padding: '4px 10px',
          cursor: 'pointer',
          outline: 'none',
        }}
      >
        <option value="">{labels.allCompetitions}</option>
        {competitions.map(comp => (
          <option key={comp.id} value={comp.slug}>{comp.name}</option>
        ))}
      </select>
    </div>
  )
}
