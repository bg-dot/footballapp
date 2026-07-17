import { unstable_cache } from 'next/cache'
import Image from 'next/image'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import HeroCta from './HeroCta'

// Platform totals change slowly; cache for an hour
const getPlatformStats = unstable_cache(fetchPlatformStats, ['platform-stats'], { revalidate: 3600 })

async function fetchPlatformStats() {
  const supabase = createSupabaseAdminClient()
  const [matches, teams, competitions, comps] = await Promise.all([
    supabase.from('matches').select('id', { count: 'exact', head: true }),
    supabase.from('teams').select('id', { count: 'exact', head: true }),
    supabase.from('competitions').select('id', { count: 'exact', head: true }),
    supabase.from('competitions').select('country'),
  ])
  const countries = new Set((comps.data ?? []).map(c => c.country).filter(Boolean)).size
  return {
    matches: matches.count ?? 0,
    teams: teams.count ?? 0,
    competitions: competitions.count ?? 0,
    countries,
  }
}

function StatItem({ value, label }: { value: number; label: string }) {
  if (!value) return null
  return (
    <div>
      <div style={{ fontFamily: 'Georgia, serif', fontSize: '22px', fontWeight: 700, color: '#eee8dc', lineHeight: 1 }}>
        {value.toLocaleString()}
      </div>
      <div style={{ fontSize: '11px', color: '#9ab', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: '4px' }}>
        {label}
      </div>
    </div>
  )
}

export type HeroMessages = {
  kicker: string
  titleLine1: string
  titleLine2: string
  description: string
  statMatches: string
  statClubs: string
  statCompetitions: string
  statCountries: string
}

export default async function HeroSection({ t }: { t: HeroMessages }) {
  const stats = await getPlatformStats()

  return (
    <section className="hero-section w-full" style={{ position: 'relative', marginTop: '-52px', minHeight: '480px', height: '64vw', maxHeight: '696px', background: 'var(--bg)' }}>
      <Image
        src="/hero-world-cup.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        style={{ objectFit: 'cover', objectPosition: 'center 8%' }}
      />

      {/* Letterboxd-style edge transparency: the photograph dissolves into
          the page at both sides while the centre remains legible. */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: [
          'linear-gradient(90deg, #0f151b 0%, rgba(15,21,27,0.92) 7%, rgba(15,21,27,0.42) 24%, transparent 40%, transparent 60%, rgba(15,21,27,0.42) 76%, rgba(15,21,27,0.92) 93%, #0f151b 100%)',
          'radial-gradient(ellipse 76% 82% at 50% 49%, rgba(15,21,27,0.34) 0%, rgba(15,21,27,0.5) 70%, rgba(15,21,27,0.68) 100%)',
          'linear-gradient(180deg, rgba(15,21,27,0.18) 0%, transparent 48%, rgba(15,21,27,0.34) 100%)',
        ].join(', '),
      }} />

      {/* Bottom fade into page */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '120px',
        background: 'linear-gradient(to bottom, transparent, var(--bg))',
      }} />

      {/* Text content — centered */}
      <div className="page-content" style={{
        position: 'relative',
        zIndex: 10,
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <div style={{ maxWidth: '640px', textAlign: 'center' }}>
          <div style={{
            fontSize: '12px',
            fontWeight: 700,
            color: '#c8782a',
            textTransform: 'uppercase',
            letterSpacing: '0.22em',
            marginBottom: '14px',
          }}>
            {t.kicker}
          </div>
          <h1 style={{
            fontFamily: 'Georgia, serif',
            fontSize: 'clamp(26px, 3.2vw, 40px)',
            fontWeight: 700,
            color: '#eee8dc',
            lineHeight: 1.2,
            marginBottom: '16px',
          }}>
            {t.titleLine1}<br />{t.titleLine2}
          </h1>
          <p style={{ fontSize: '15px', color: '#9ab', lineHeight: 1.7, marginBottom: '24px' }}>
            {t.description}
          </p>
          <HeroCta />

          {(stats.matches > 0 || stats.teams > 0) && (
            <div style={{ display: 'flex', gap: '32px', marginTop: '36px', flexWrap: 'wrap', justifyContent: 'center' }}>
              <StatItem value={stats.matches} label={t.statMatches} />
              <StatItem value={stats.teams} label={t.statClubs} />
              <StatItem value={stats.competitions} label={t.statCompetitions} />
              <StatItem value={stats.countries} label={t.statCountries} />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
