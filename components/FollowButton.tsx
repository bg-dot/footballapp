'use client'
import { useState } from 'react'
import { track } from '@/lib/analytics'
import { useMessages } from '@/lib/i18n/client'

export default function FollowButton({
  userId,
  initialFollowing,
  firstFollowSurface = false,
}: {
  userId: string
  initialFollowing: boolean
  // Set on surfaces whose whole purpose is getting a new user's first follow
  // (onboarding suggestions) so that milestone is distinguishable from every
  // other follow_user event in the funnel. A plain boolean, not a callback —
  // this component is rendered from Server Components, which can't pass
  // functions as props across the RSC boundary.
  firstFollowSurface?: boolean
}) {
  const { common } = useMessages()
  const [following, setFollowing] = useState(initialFollowing)
  const [loading, setLoading] = useState(false)
  const [hovered, setHovered] = useState(false)

  async function toggle() {
    if (loading) return
    const desiredFollowing = !following
    setLoading(true)
    try {
      const res = await fetch('/api/follow-user', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, following: desiredFollowing }),
      })
      if (!res.ok) return

      const data = await res.json() as { following: boolean; changed: boolean }
      setFollowing(data.following)
      if (data.changed && data.following) {
        track('follow_user')
        if (firstFollowSurface) track('first_follow_completed')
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
      aria-pressed={following}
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
      {loading ? '…' : following ? (isUnfollow ? common.unfollow : common.following) : common.follow}
    </button>
  )
}
