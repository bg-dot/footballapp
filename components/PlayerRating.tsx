'use client'
import { useState } from 'react'

function StarPicker({
  value,
  onChange,
  loading,
}: {
  value: number | null
  onChange: (v: number) => void
  loading: boolean
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const active = hovered ?? value

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
      {[1, 2, 3, 4, 5].map(i => (
        <button
          key={i}
          onClick={() => !loading && onChange(i)}
          onMouseEnter={() => setHovered(i)}
          onMouseLeave={() => setHovered(null)}
          style={{
            background: 'none',
            border: 'none',
            padding: '2px',
            cursor: loading ? 'not-allowed' : 'pointer',
            lineHeight: 1,
            color: active !== null && i <= active ? '#e8b830' : '#2e2e2e',
            transition: 'color 0.1s, transform 0.1s',
            transform: hovered !== null && i <= hovered ? 'scale(1.15)' : 'scale(1)',
            display: 'flex',
          }}
        >
          <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        </button>
      ))}
      {value !== null && (
        <span style={{ fontSize: '12px', color: '#8a8278', marginLeft: '8px' }}>
          {loading ? 'Saving…' : `${value}/5`}
        </span>
      )}
    </div>
  )
}

export default function PlayerRating({
  playerId,
  isLoggedIn,
  initialRating,
  avgRating,
  totalRatings,
}: {
  playerId: string
  isLoggedIn: boolean
  initialRating: number | null
  avgRating: number | null
  totalRatings: number
}) {
  const toDisplay = (v: number | null) => v !== null ? Math.round(v / 2) : null
  const toStore = (v: number) => v * 2

  const [displayRating, setDisplayRating] = useState<number | null>(toDisplay(initialRating))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRate(stars: number) {
    if (loading) return
    const prev = displayRating
    setDisplayRating(stars)
    setError(null)
    setLoading(true)
    try {
      const res = await fetch('/api/rate-player', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player_id: playerId, rating: toStore(stars) }),
      })
      if (!res.ok) {
        const json = await res.json()
        setDisplayRating(prev)
        setError(json.error ?? 'Failed to save rating')
      }
    } catch {
      setDisplayRating(prev)
      setError('Network error — try again')
    }
    setLoading(false)
  }

  return (
    <div style={{
      background: '#181818',
      border: '1px solid #242424',
      borderRadius: '10px',
      padding: '20px 24px',
      marginBottom: '24px',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '12px' }}>
        <div style={{
          fontSize: '10px', color: '#5a5858', textTransform: 'uppercase',
          letterSpacing: '0.1em', fontWeight: 700,
        }}>
          {isLoggedIn ? 'Your rating' : 'Fan rating'}
        </div>
        {avgRating != null && (
          <div style={{ fontSize: '12px', color: '#8a8278' }}>
            <span style={{ color: '#e8b830', fontWeight: 700 }}>{(avgRating / 2).toFixed(1)}</span> / 5
            {' · '}{totalRatings} {totalRatings === 1 ? 'rating' : 'ratings'}
          </div>
        )}
      </div>

      {isLoggedIn ? (
        <>
          <StarPicker value={displayRating} onChange={handleRate} loading={loading} />
          {error && <div style={{ fontSize: '11px', color: '#d06858', marginTop: '4px' }}>{error}</div>}
        </>
      ) : (
        <div style={{ fontSize: '13px', color: '#525050' }}>
          <a href="/login" style={{ color: '#c8782a', fontWeight: 600 }}>Sign in</a> to rate this player
        </div>
      )}
    </div>
  )
}
