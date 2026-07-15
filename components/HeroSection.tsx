import { unstable_cache } from 'next/cache'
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
    <section className="w-full" style={{ position: 'relative', marginTop: '-52px', minHeight: '480px', height: '64vw', maxHeight: '696px', background: '#14181c' }}>
      {/* Respect prefers-reduced-motion: CSS-only swap (no client JS) hides
          the autoplaying video and shows a static poster frame instead. */}
      <style>{`
        @media (prefers-reduced-motion: reduce) {
          .hero-video { display: none; }
          .hero-video-static { display: block !important; }
        }
      `}</style>
      {/* Background video — the poster image shows until it loads (and
          stays if /hero.mp4 is missing, so the old hero is the fallback) */}
      <video
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        poster="/hero-world-cup.jpg"
        aria-label="Football highlights"
        className="hero-video"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center 8%',
        }}
      >
        <source src="/hero.mp4" type="video/mp4" />
      </video>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/hero-world-cup.jpg"
        alt=""
        className="hero-video-static"
        style={{
          display: 'none',
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center 8%',
        }}
      />

      {/* Dark overlay for readability — symmetric, text sits centered */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'radial-gradient(ellipse 90% 90% at 50% 50%, rgba(20,24,28,0.82) 0%, rgba(20,24,28,0.55) 60%, rgba(20,24,28,0.35) 100%)',
      }} />

      {/* Bottom fade into page */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '120px',
        background: 'linear-gradient(to bottom, transparent, #14181c)',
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
