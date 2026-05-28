'use client'
import { useRouter } from 'next/navigation'

interface Props {
  rounds: string[]
  currentRound: string
  competitionSlug: string
  season: string
  basePath?: string
}

export default function RoundSelect({ rounds, currentRound, competitionSlug, season, basePath = '/matches' }: Props) {
  const router = useRouter()

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const params = new URLSearchParams()
    if (basePath === '/matches') params.set('competition', competitionSlug)
    params.set('season', season)
    params.set('round', e.target.value)
    router.push(`${basePath}?${params.toString()}`)
  }

  return (
    <select
      value={currentRound}
      onChange={handleChange}
      style={{
        background: 'var(--bg3)',
        color: 'var(--text)',
        border: '1px solid var(--border)',
        borderRadius: '3px',
        fontSize: '12px',
        padding: '3px 8px',
        cursor: 'pointer',
        maxWidth: '220px',
      }}
    >
      {rounds.map((r) => (
        <option key={r} value={r}>{r}</option>
      ))}
    </select>
  )
}
