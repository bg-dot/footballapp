'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function LikeListButton({
  listId,
  initialLiked,
  initialCount,
  isLoggedIn,
}: {
  listId: string
  initialLiked: boolean
  initialCount: number
  isLoggedIn: boolean
}) {
  const router = useRouter()
  const [liked, setLiked] = useState(initialLiked)
  const [count, setCount] = useState(initialCount)
  const [loading, setLoading] = useState(false)

  async function toggle() {
    if (!isLoggedIn) {
      router.push('/login')
      return
    }
    if (loading) return
    setLoading(true)
    const wasLiked = liked
    setLiked(!wasLiked)
    setCount(c => Math.max(0, c + (wasLiked ? -1 : 1)))
    const res = await fetch('/api/like-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ list_id: listId }),
    })
    if (!res.ok) {
      setLiked(wasLiked)
      setCount(c => Math.max(0, c + (wasLiked ? 1 : -1)))
    }
    setLoading(false)
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        background: liked ? 'rgba(220,60,90,0.1)' : '#1e1e1e',
        color: liked ? '#f06080' : '#8a8278',
        border: `1px solid ${liked ? 'rgba(220,60,90,0.35)' : '#2e2e2e'}`,
        borderRadius: '999px',
        padding: '5px 14px',
        fontSize: '13px',
        fontWeight: 600,
        cursor: loading ? 'not-allowed' : 'pointer',
        transition: 'all 0.15s',
      }}
    >
      {liked ? '♥' : '♡'} {count}
    </button>
  )
}
