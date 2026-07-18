'use client'
import { useState } from 'react'

export default function BlockButton({
  userId,
  initialBlocked,
  t,
}: {
  userId: string
  initialBlocked: boolean
  t: { block: string; unblock: string }
}) {
  const [blocked, setBlocked] = useState(initialBlocked)
  const [loading, setLoading] = useState(false)

  async function toggle() {
    setLoading(true)
    try {
      const res = await fetch('/api/block-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      })
      if (res.ok) {
        const data = await res.json()
        setBlocked(data.blocked)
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
        color: blocked ? '#d06858' : '#8a8278',
        border: `1px solid ${blocked ? 'rgba(168,52,40,0.4)' : '#3a3a3a'}`,
        borderRadius: '3px',
        padding: '4px 9px',
        background: 'none',
        cursor: loading ? 'not-allowed' : 'pointer',
        opacity: loading ? 0.6 : 1,
      }}
    >
      {loading ? '…' : blocked ? t.unblock : t.block}
    </button>
  )
}
