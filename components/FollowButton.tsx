'use client'
import { useState } from 'react'

export default function FollowButton({
  userId,
  initialFollowing,
}: {
  userId: string
  initialFollowing: boolean
}) {
  const [following, setFollowing] = useState(initialFollowing)
  const [loading, setLoading] = useState(false)
  const [hovered, setHovered] = useState(false)

  async function toggle() {
    setLoading(true)
    try {
      const res = await fetch('/api/follow-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      })
      if (res.ok) {
        const data = await res.json()
        setFollowing(data.following)
      }
    } finally {
      setLoading(false)
    }
  }

  const isUnfollow = following && hovered

  return (
    <button
      onClick={toggle}
      disabled={loading}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        fontSize: '12px',
        fontWeight: 600,
        padding: '5px 14px',
        borderRadius: '4px',
        border: following ? '1px solid #3a3a3a' : '1px solid #c8782a',
        background: following
          ? isUnfollow ? 'rgba(168,52,40,0.12)' : '#2a2a2a'
          : '#c8782a',
        color: following
          ? isUnfollow ? '#d06858' : '#aaa8a0'
          : '#fff',
        cursor: loading ? 'not-allowed' : 'pointer',
        opacity: loading ? 0.6 : 1,
        transition: 'all 0.15s',
        whiteSpace: 'nowrap',
      }}
    >
      {loading ? '…' : following ? (isUnfollow ? 'Unfollow' : 'Following') : 'Follow'}
    </button>
  )
}
