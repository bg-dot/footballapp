'use client'

import { useState } from 'react'

// Click-to-play highlight video over the match hero — never autoplays.
// Sourced only from the hardcoded official-channel allowlist in
// scripts/sync-highlights.js (see that file for the copyright-safety
// reasoning), via youtube-nocookie.com's privacy-enhanced embed.
export default function MatchHeroVideo({ videoId, label }: { videoId: string; label: string }) {
  const [playing, setPlaying] = useState(false)

  if (playing) {
    return (
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`}
        title={label}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    )
  }

  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      aria-label={`Play highlights: ${label}`}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        border: 0,
        padding: 0,
        cursor: 'pointer',
        backgroundImage: `url(https://i.ytimg.com/vi/${videoId}/hqdefault.jpg)`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <span style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: '64px',
        height: '64px',
        borderRadius: '50%',
        background: 'rgba(20,15,10,0.75)',
        border: '2px solid rgba(255,255,255,0.85)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="#fff">
          <polygon points="6 3 21 12 6 21" />
        </svg>
      </span>
      <span style={{
        position: 'absolute',
        bottom: '10px',
        left: '10px',
        fontSize: '11px',
        fontWeight: 700,
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        color: '#fff',
        textShadow: '0 1px 4px rgba(0,0,0,0.8)',
      }}>
        Watch highlights
      </span>
    </button>
  )
}
