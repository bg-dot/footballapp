'use client'

import { useState } from 'react'

// Letterboxd's core trick: rate right from the list, no navigation into the
// detail page. Lives inside a <Link> row on /matches, so every handler stops
// propagation to keep clicks from also navigating.
export default function PosterRating({
  matchId,
  initialRating,
}: {
  matchId: string
  initialRating: number | null // display scale, 1-5
}) {
  const [rating, setRating] = useState<number | null>(initialRating)
  const [hovered, setHovered] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const active = hovered ?? rating

  async function handleRate(e: React.MouseEvent, stars: number) {
    e.preventDefault()
    e.stopPropagation()
    if (loading) return
    const prev = rating
    setRating(stars)
    setLoading(true)
    try {
      const res = await fetch('/api/rate-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match_id: matchId, rating: stars * 2 }),
      })
      if (!res.ok) setRating(prev)
    } catch {
      setRating(prev)
    }
    setLoading(false)
  }

  return (
    <div
      onClick={e => { e.preventDefault(); e.stopPropagation() }}
      style={{ display: 'flex', justifyContent: 'center', gap: '1px', marginTop: '5px' }}
    >
      {[1, 2, 3, 4, 5].map(i => (
        <button
          key={i}
          type="button"
          onClick={e => handleRate(e, i)}
          onMouseEnter={() => setHovered(i)}
          onMouseLeave={() => setHovered(null)}
          disabled={loading}
          aria-label={`Rate ${i} star${i > 1 ? 's' : ''}`}
          style={{
            background: 'none',
            border: 'none',
            padding: '1px',
            cursor: loading ? 'not-allowed' : 'pointer',
            lineHeight: 1,
            display: 'flex',
            color: active !== null && i <= active ? '#e8b830' : '#3a3a3a',
          }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        </button>
      ))}
    </div>
  )
}
