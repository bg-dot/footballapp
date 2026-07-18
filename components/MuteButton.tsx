'use client'
import { useState } from 'react'

export default function MuteButton({
  userId,
  initialMuted,
  t,
}: {
  userId: string
  initialMuted: boolean
  t: { mute: string; unmute: string }
}) {
  const [muted, setMuted] = useState(initialMuted)
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setLoading(true)
    try {
      const res = await fetch('/api/mute-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      })
      if (res.ok) {
        const data = await res.json()
        setMuted(data.muted)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      style={{
        fontSize: '11px',
        fontWeight: 700,
        color: muted ? '#c8a040' : '#8a8278',
        border: `1px solid ${muted ? 'rgba(200,160,64,0.4)' : '#3a3a3a'}`,
        borderRadius: '3px',
        padding: '4px 9px',
        background: 'none',
        cursor: loading ? 'not-allowed' : 'pointer',
        opacity: loading ? 0.6 : 1,
      }}
    >
      {loading ? '…' : muted ? t.unmute : t.mute}
    </button>
  )
}
