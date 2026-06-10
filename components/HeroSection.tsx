import Image from "next/image"
import Link from "next/link"
import { unstable_cache } from 'next/cache'
import { createSupabaseAdminClient } from '@/lib/supabase-server'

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

export default async function HeroSection() {
  const stats = await getPlatformStats()

  return (
    <section className="w-full" style={{ position: 'relative', minHeight: '440px', height: '54vw', maxHeight: '580px', background: '#14181c' }}>
      {/* Wide landscape image */}
      <Image
        src="/hero-world-cup.jpg"
        alt="Messi vs Mbappe World Cup Final"
        fill
        priority
        className="object-cover"
        style={{ objectPosition: 'center 20%' }}
        sizes="100vw"
      />

      {/* Dark overlay for readability */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(to right, rgba(20,24,28,0.92) 0%, rgba(20,24,28,0.80) 40%, rgba(20,24,28,0.45) 75%, rgba(20,24,28,0.2) 100%)',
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

      {/* Text content */}
      <div className="page-content" style={{
        position: 'relative',
        zIndex: 10,
        height: '100%',
        display: 'flex',
        alignItems: 'center',
      }}>
        <div style={{ maxWidth: '560px' }}>
          <h2 style={{
            fontFamily: 'Georgia, serif',
            fontSize: 'clamp(26px, 3.2vw, 40px)',
            fontWeight: 700,
            color: '#eee8dc',
            lineHeight: 1.2,
            marginBottom: '16px',
          }}>
            Track Football.<br />Share Football.
          </h2>
          <p style={{ fontSize: '15px', color: '#9ab', lineHeight: 1.7, marginBottom: '24px' }}>
            90X is your football match diary. Log every match you watch, rate it out of five,
            write your take, build lists, predict scores against our AI and follow fans
            who watch the game like you do.
          </p>
          <Link href="/signup" style={{
            display: 'inline-block',
            background: '#c8782a',
            color: '#fff',
            fontSize: '15px',
            fontWeight: 600,
            padding: '12px 28px',
            borderRadius: '4px',
            textDecoration: 'none',
          }}>
            Get started, it&apos;s free
          </Link>

          {(stats.matches > 0 || stats.teams > 0) && (
            <div style={{ display: 'flex', gap: '32px', marginTop: '36px', flexWrap: 'wrap' }}>
              <StatItem value={stats.matches} label="matches" />
              <StatItem value={stats.teams} label="clubs" />
              <StatItem value={stats.competitions} label="competitions" />
              <StatItem value={stats.countries} label="countries" />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
