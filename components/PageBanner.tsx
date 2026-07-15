'use client'
import { usePathname } from 'next/navigation'
import { ACCENTS } from '@/lib/palette'

// Pages that render their own full-bleed hero (and handle the navbar
// overlay themselves) skip the generic banner entirely.
const NO_BANNER_PREFIXES = ['/match/', '/login', '/signup', '/setup-profile', '/world-cup']

// Each section carries its own accent from the shared World Cup palette
// so the banners stop being uniformly grey.
const SECTIONS: Record<string, { title: string; accent: string }> = {
  '/feed': { title: 'Feed', accent: '#f47c20' },
  '/matches': { title: 'Matches', accent: '#3358e0' },
  '/game': { title: 'Beat the Model', accent: '#7b61d6' },
  '/leagues': { title: 'Leagues', accent: '#00b07c' },
  '/members': { title: 'Members', accent: '#27c4c1' },
  '/lists': { title: 'Lists', accent: '#c9b6f0' },
  '/tickets': { title: 'My Tickets', accent: '#f47c20' },
  '/settings': { title: 'Settings', accent: '#27c4c1' },
  '/search': { title: 'Search', accent: '#3358e0' },
  '/daily': { title: 'Daily Challenge', accent: '#e8112d' },
  '/notifications': { title: 'Notifications', accent: '#f47c20' },
  '/players': { title: 'Players', accent: '#00b07c' },
  '/about': { title: 'About', accent: '#00b07c' },
  '/contact': { title: 'Contact', accent: '#3358e0' },
  '/privacy': { title: 'Privacy', accent: '#27c4c1' },
  '/terms': { title: 'Terms', accent: '#7b61d6' },
}

export default function PageBanner() {
  const path = usePathname()

  if (path === '/') return null
  if (NO_BANNER_PREFIXES.some((p) => path.startsWith(p))) return null

  const segment = '/' + path.split('/')[1]
  const section = SECTIONS[segment]
  const title = section?.title
  const accent = section?.accent ?? '#c8782a'

  return (
    <div style={{
      marginTop: '-52px',
      height: '110px',
      display: 'flex',
      alignItems: 'flex-end',
      background: 'linear-gradient(135deg, #20201d 0%, #1a1a1a 55%, #1c1815 100%)',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* Faint diagonal stripes in the section accent (World Cup style) */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: `repeating-linear-gradient(115deg, ${accent} 0, ${accent} 42px, transparent 42px, transparent 120px)`,
        opacity: 0.06,
      }} />
      <div style={{
        position: 'absolute',
        inset: 0,
        background: `radial-gradient(ellipse 60% 100% at 15% 100%, ${accent}33, transparent 70%)`,
      }} />
      {title && (
        // Decorative section chrome, not the page's title — every route this
        // renders on already has its own <h1>. A real heading tag here would
        // duplicate/compete with it (bad for SEO relevance signals), so this
        // is deliberately a <div>, styled identically to before.
        <div className="page-content" style={{ position: 'relative', width: '100%', paddingBottom: '18px' }}>
          <div style={{
            fontFamily: 'Georgia, serif',
            fontSize: 'clamp(22px, 3vw, 30px)',
            fontWeight: 700,
            color: '#eee8dc',
            margin: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
          }}>
            <span style={{
              width: '26px',
              height: '5px',
              borderRadius: '3px',
              background: accent,
              display: 'inline-block',
              flexShrink: 0,
            }} />
            {title}
          </div>
        </div>
      )}
      {/* Thin rainbow base line, echoing the World Cup header */}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, display: 'flex', height: '3px' }}>
        {ACCENTS.map(c => <div key={c} style={{ flex: 1, background: c, opacity: 0.85 }} />)}
      </div>
    </div>
  )
}
