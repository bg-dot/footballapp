'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

// Optimistic like toggle for takes (posts) — mirrors LikeCommentButton;
// signed-out users get bounced to login (the API returns 401).
export default function LikePostButton({
  postId,
  initialCount,
  initialLiked,
}: {
  postId: string
  initialCount: number
  initialLiked: boolean
}) {
  const router = useRouter()
  const [liked, setLiked] = useState(initialLiked)
  const [count, setCount] = useState(initialCount)
  const [busy, setBusy] = useState(false)

  async function toggle() {
    if (busy) return
    setBusy(true)
    const wasLiked = liked
    setLiked(!wasLiked)
    setCount(c => c + (wasLiked ? -1 : 1))
    try {
      const res = await fetch('/api/like-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId }),
      })
      if (res.status === 401) {
        setLiked(wasLiked)
        setCount(c => c + (wasLiked ? 1 : -1))
        router.push('/login')
        return
      }
      if (!res.ok) throw new Error()
      const { liked: serverLiked } = await res.json()
      setLiked(serverLiked)
    } catch {
      setLiked(wasLiked)
      setCount(c => c + (wasLiked ? 1 : -1))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      onClick={toggle}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        padding: 0,
        fontSize: '13px',
        fontWeight: 600,
        color: liked ? '#e8112d' : '#6a665c',
        transition: 'color 0.1s',
      }}
      aria-label={liked ? 'Unlike' : 'Like'}
    >
      {liked ? '♥' : '♡'} {count}
    </button>
  )
}
