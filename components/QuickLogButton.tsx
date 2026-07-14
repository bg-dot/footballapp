'use client'

import { useState } from 'react'
import Link from 'next/link'
import { track } from '@/lib/analytics'

// One-tap "log this match" used on the welcome page. Same endpoint the match
// page uses; on success it invites the new user to rate it.
export default function QuickLogButton({ matchId }: { matchId: string }) {
  const [logged, setLogged] = useState(false)
  const [loading, setLoading] = useState(false)

  async function log() {
    if (loading || logged) return
    setLoading(true)
    try {
      const res = await fetch('/api/log-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match_id: matchId }),
      })
      const json = await res.json()
      if (json.logged) {
        track('first_log')
        setLogged(true)
      }
    } catch { /* leave the button usable for a retry */ }
    setLoading(false)
  }

  if (logged) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span style={{ fontSize: '13px', fontWeight: 700, color: '#6dc86b' }}>✓ Logged!</span>
        <Link href={`/match/${matchId}`} style={{ fontSize: '13px', color: '#c8782a', fontWeight: 600 }}>
          Rate it →
        </Link>
      </div>
    )
  }

  return (
    <button
      onClick={log}
      disabled={loading}
      style={{
        background: '#c8782a', color: '#1a1a1a', border: 'none', borderRadius: '4px',
        padding: '8px 18px', fontSize: '13px', fontWeight: 700,
        cursor: loading ? 'wait' : 'pointer',
      }}
    >
      {loading ? 'Logging…' : 'I watched this'}
    </button>
  )
}
