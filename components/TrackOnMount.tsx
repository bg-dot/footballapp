'use client'

import { useEffect, useRef } from 'react'
import { track, type AnalyticsEvent } from '@/lib/analytics'

// Fires a single analytics event once, on mount — the standard hook for
// "viewed" events (landing_viewed, feed_viewed) on Server Component pages
// that can't call track() themselves. Renders nothing.
export default function TrackOnMount({
  event,
  props,
}: {
  event: AnalyticsEvent
  props?: Record<string, string | number | boolean>
}) {
  const fired = useRef(false)

  useEffect(() => {
    if (fired.current) return
    fired.current = true
    track(event, props)
  }, [event, props])

  return null
}
