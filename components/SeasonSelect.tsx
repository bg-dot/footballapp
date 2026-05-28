'use client'
import { useRouter } from 'next/navigation'

interface Props {
  seasons: string[]
  currentSeason: string
  competitionSlug: string
  basePath?: string
}

export default function SeasonSelect({ seasons, currentSeason, competitionSlug, basePath = '/matches' }: Props) {
  const router = useRouter()

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const params = new URLSearchParams()
    if (basePath === '/matches') params.set('competition', competitionSlug)
    params.set('season', e.target.value)
    router.push(`${basePath}?${params.toString()}`)
  }

  function formatYear(year: string): string {
    const n = parseInt(year, 10)
    if (isNaN(n)) return year
    return `${n}/${String(n + 1).slice(-2)}`
  }

  return (
    <select
      value={currentSeason}
      onChange={handleChange}
      style={{
        background: 'var(--bg3)',
        color: 'var(--text)',
        border: '1px solid var(--border)',
        borderRadius: '3px',
        fontSize: '12px',
        padding: '3px 8px',
        cursor: 'pointer',
      }}
    >
      {seasons.map((y) => (
        <option key={y} value={y}>{formatYear(y)}</option>
      ))}
    </select>
  )
}
