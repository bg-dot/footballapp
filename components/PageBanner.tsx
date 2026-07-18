'use client'
import { usePathname } from 'next/navigation'
import { ACCENTS } from '@/lib/palette'
import { useMessages } from '@/lib/i18n/client'
import { splitLocale } from '@/lib/i18n/config'

// Pages that render their own full-bleed hero (and handle the navbar
// overlay themselves) skip the generic banner entirely.
const NO_BANNER_PREFIXES = ['/match/', '/login', '/signup', '/setup-profile', '/world-cup']

// Each section carries its own accent from the shared World Cup palette
// so the banners stop being uniformly grey.
const ACCENT_BY_SECTION: Record<string, string> = {
  '/feed': '#f47c20',
  '/matches': '#3358e0',
  '/game': '#7b61d6',
  '/leagues': '#00b07c',
  '/members': '#27c4c1',
  '/lists': '#c9b6f0',
  '/tickets': '#f47c20',
  '/settings': '#27c4c1',
  '/search': '#3358e0',
  '/daily': '#e8112d',
  '/notifications': '#f47c20',
  '/players': '#00b07c',
  '/about': '#00b07c',
  '/contact': '#3358e0',
  '/privacy': '#27c4c1',
  '/terms': '#7b61d6',
}

export default function PageBanner() {
  const path = usePathname()
  const { nav, footer, common } = useMessages()
  // usePathname() returns the raw URL including the /tr prefix — strip it
  // before matching sections, otherwise every Turkish route falls through to
  // an unmatched segment and silently loses its title (the banner bar still
  // rendered, just title-less).
  const { path: purePath } = splitLocale(path)

  if (purePath === '/') return null
  if (NO_BANNER_PREFIXES.some((p) => purePath.startsWith(p))) return null

  const segment = '/' + purePath.split('/')[1]
  const titleBySection: Record<string, string> = {
    '/feed': nav.feed,
    '/matches': nav.matches,
    '/game': nav.game,
    '/leagues': nav.leagues,
    '/members': nav.members,
    '/lists': nav.lists,
    '/tickets': nav.myTickets,
    '/settings': nav.settings,
    '/search': common.search,
    '/daily': common.dailyChallenge,
    '/notifications': common.notifications,
    '/players': nav.players,
    '/about': footer.about,
    '/contact': footer.contact,
    '/privacy': footer.privacy,
    '/terms': footer.terms,
  }
  const title = titleBySection[segment]
  const accent = ACCENT_BY_SECTION[segment] ?? '#c8782a'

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
