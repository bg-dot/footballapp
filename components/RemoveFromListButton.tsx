'use client'
import { useState } from 'react'

export default function RemoveFromListButton({
  listId,
  matchId,
}: {
  listId: string
  matchId: string
}) {
  const [removing, setRemoving] = useState(false)
  const [removed, setRemoved] = useState(false)

  async function handleRemove() {
    if (removing || removed) return
    setRemoving(true)
    await fetch('/api/list-match', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ list_id: listId, match_id: matchId }),
    })
    setRemoved(true)
    setRemoving(false)
  }

  if (removed) return null

  return (
    <button
      onClick={handleRemove}
      disabled={removing}
      title="Remove from list"
      style={{
        position: 'absolute',
        top: '10px',
        right: '10px',
        background: 'rgba(168,52,40,0.85)',
        color: '#fff',
        border: 'none',
        borderRadius: '3px',
        padding: '3px 7px',
        fontSize: '11px',
        cursor: removing ? 'not-allowed' : 'pointer',
        opacity: removing ? 0.6 : 1,
      }}
    >
      ✕
    </button>
  )
}
