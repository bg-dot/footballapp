'use client'

import { useEffect, useState } from 'react'
import Link from './LocaleLink'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'

type Action = { href: string; label: string; tone: 'team' | 'match' | 'daily' | 'share' }

export default function NextBestAction({
  teamLabel,
  matchLabel,
  dailyLabel,
  shareLabel,
}: {
  teamLabel: string
  matchLabel: string
  dailyLabel: string
  shareLabel: string
}) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [action, setAction] = useState<Action | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || cancelled) return

      const today = new Date().toISOString().slice(0, 10)
      const [profile, logs, ratings, daily] = await Promise.all([
        supabase.from('users').select('favorite_team_id').eq('id', user.id).maybeSingle(),
        supabase.from('user_match_logs').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('user_match_ratings').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('user_daily_plays').select('id').eq('user_id', user.id).eq('day', today).maybeSingle(),
      ])
      if (cancelled) return

      if (!profile.data?.favorite_team_id) {
        setAction({ href: '/settings', label: teamLabel, tone: 'team' })
      } else if ((logs.count ?? 0) + (ratings.count ?? 0) === 0) {
        setAction({ href: '/matches', label: matchLabel, tone: 'match' })
      } else if (!daily.data) {
        setAction({ href: '/daily', label: dailyLabel, tone: 'daily' })
      } else {
        setAction({ href: '/feed?compose=1', label: shareLabel, tone: 'share' })
      }
    }
    load()
    return () => { cancelled = true }
  }, [dailyLabel, matchLabel, shareLabel, supabase, teamLabel])

  if (!action) return null

  const accent = action.tone === 'daily' ? '#e8112d' : action.tone === 'share' ? '#4fbfbf' : '#c8782a'
  return (
    <div className="container" style={{ padding: '20px 0 0' }}>
      <Link
        href={action.href}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#1e1e1e',
          border: `1px solid ${accent}55`,
          borderRadius: '8px',
          padding: '15px 18px',
          color: '#eee8dc',
          fontSize: '14px',
          fontWeight: 650,
          textDecoration: 'none',
        }}
      >
        <span>{action.label}</span>
        <span aria-hidden="true" style={{ color: accent }}>→</span>
      </Link>
    </div>
  )
}
