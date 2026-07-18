'use client'

import { useEffect, useState } from 'react'
import Link from './LocaleLink'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import { t as interpolate } from '@/lib/i18n/interpolate'

export type DailyGameHomeWidgetMessages = {
  homeWidgetCTA: string
  homeWidgetPlayed: string
}

// Signed-in homepage nudge toward the daily game — the cheapest, highest-
// leverage return-reason a small community has (see
// docs/product-review-roadmap.md P1 1.1). Client-side self-fetch so the
// homepage stays ISR-cacheable for everyone else (same pattern as
// YourTeamSection). Deliberately doesn't try to identify *which* match is
// today's — that logic lives server-side only (lib/daily.ts imports the
// admin client) — just whether this user has already played today.
export default function DailyGameHomeWidget({ t }: { t: DailyGameHomeWidgetMessages }) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [status, setStatus] = useState<'loading' | 'signed-out' | 'not-played' | 'played'>('loading')
  const [points, setPoints] = useState<number | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setStatus('signed-out'); return }
      const today = new Date().toISOString().slice(0, 10)
      const { data } = await supabase
        .from('user_daily_plays')
        .select('points')
        .eq('user_id', session.user.id)
        .eq('day', today)
        .maybeSingle()
      if (data) {
        setPoints(data.points)
        setStatus('played')
      } else {
        setStatus('not-played')
      }
    }
    load()
  }, [supabase])

  if (status === 'loading' || status === 'signed-out') return null

  return (
    <Link href="/daily" style={{
      display: 'block',
      background: status === 'played' ? 'rgba(45,100,43,0.12)' : 'rgba(232,17,45,0.08)',
      border: `1px solid ${status === 'played' ? 'rgba(45,100,43,0.4)' : 'rgba(232,17,45,0.3)'}`,
      borderRadius: '8px',
      padding: '14px 18px',
      fontSize: '14px',
      fontWeight: 600,
      color: status === 'played' ? '#7dc97b' : '#e8e0d8',
      textDecoration: 'none',
    }}>
      {status === 'played' ? interpolate(t.homeWidgetPlayed, { points: points ?? 0 }) : t.homeWidgetCTA}
    </Link>
  )
}
