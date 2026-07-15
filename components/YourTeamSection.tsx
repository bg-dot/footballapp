'use client'
import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import SectionSkeleton from './SectionSkeleton'

type TeamMatch = {
  id: string
  home_score: number | null
  away_score: number | null
  status: string
  kickoff_at: string
  home_team: { name: string } | null
  away_team: { name: string } | null
}

// Client-side so the home page stays statically cached for everyone;
// only signed-in users with a favorite team see this section.
export default function YourTeamSection() {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [team, setTeam] = useState<{ id: string; name: string; logo_url: string | null } | null>(null)
  const [next, setNext] = useState<TeamMatch | null>(null)
  const [recent, setRecent] = useState<TeamMatch[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setLoading(false); return }

      const { data: user } = await supabase
        .from('users')
        .select('favorite_team:teams(id, name, logo_url)')
        .eq('id', session.user.id)
        .maybeSingle()
      const fav = (user as { favorite_team?: { id: string; name: string; logo_url: string | null } } | null)?.favorite_team
      if (!fav) { setLoading(false); return }
      setTeam(fav)

      const select = `
        id, home_score, away_score, status, kickoff_at,
        home_team:teams!matches_home_team_id_fkey(name),
        away_team:teams!matches_away_team_id_fkey(name)
      `
      const [nextRes, recentRes] = await Promise.all([
        supabase.from('matches').select(select)
          .or(`home_team_id.eq.${fav.id},away_team_id.eq.${fav.id}`)
          .eq('status', 'scheduled')
          .gte('kickoff_at', new Date().toISOString())
          .order('kickoff_at', { ascending: true })
          .limit(1),
        supabase.from('matches').select(select)
          .or(`home_team_id.eq.${fav.id},away_team_id.eq.${fav.id}`)
          .eq('status', 'finished')
          .order('kickoff_at', { ascending: false })
          .limit(3),
      ])
      setNext(((nextRes.data ?? []) as unknown as TeamMatch[])[0] ?? null)
      setRecent((recentRes.data ?? []) as unknown as TeamMatch[])
      setLoading(false)
    }
    load()
  }, [supabase])

  if (loading) return <SectionSkeleton height={80} padding="0 0 48px" />
  if (!team || (!next && recent.length === 0)) return null

  function row(m: TeamMatch, label: string) {
    return (
      <Link key={m.id} href={`/match/${m.id}`} style={{
        display: 'flex', alignItems: 'center', gap: '12px',
        background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
        padding: '12px 16px', marginBottom: '8px', textDecoration: 'none',
      }}>
        <span style={{ fontSize: '10px', color: '#525050', textTransform: 'uppercase', letterSpacing: '0.06em', width: '52px', flexShrink: 0 }}>
          {label}
        </span>
        <span style={{ flex: 1, fontSize: '14px', color: '#ddd8cc', textAlign: 'right' }}>{m.home_team?.name}</span>
        <span style={{ fontFamily: 'Georgia, serif', fontSize: '14px', fontWeight: 700, color: '#eee8dc', minWidth: '48px', textAlign: 'center' }}>
          {m.home_score !== null && m.away_score !== null
            ? `${m.home_score} – ${m.away_score}`
            : new Date(m.kickoff_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
        </span>
        <span style={{ flex: 1, fontSize: '14px', color: '#ddd8cc' }}>{m.away_team?.name}</span>
      </Link>
    )
  }

  return (
    <section style={{ background: '#1a1a1a', padding: '0 0 48px' }}>
      <div className="container">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          {team.logo_url && (
            <Image src={team.logo_url} alt="" width={26} height={26} style={{ objectFit: 'contain' }} />
          )}
          <h2 style={{ fontFamily: 'Georgia, serif', fontSize: '20px', fontWeight: 700, color: '#eee8dc' }}>
            {team.name}
          </h2>
          <span style={{ fontSize: '11px', color: '#525050', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            your team
          </span>
        </div>
        {next && row(next, 'Next')}
        {recent.map(m => row(m, 'FT'))}
      </div>
    </section>
  )
}
