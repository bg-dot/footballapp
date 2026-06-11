'use client'
import { usePathname } from 'next/navigation'

// Pages that render their own full-bleed hero (and handle the navbar
// overlay themselves) skip the generic banner entirely.
const NO_BANNER_PREFIXES = ['/match/', '/login', '/signup', '/setup-profile']

const TITLES: Record<string, string> = {
  '/feed': 'Activity',
  '/matches': 'Matches',
  '/game': 'Beat the Model',
  '/leagues': 'Leagues',
  '/members': 'Members',
  '/lists': 'Lists',
  '/tickets': 'My Tickets',
  '/settings': 'Settings',
  '/search': 'Search',
  '/daily': 'Daily Challenge',
  '/notifications': 'Notifications',
}

export default function PageBanner() {
  const path = usePathname()

  if (path === '/') return null
  if (NO_BANNER_PREFIXES.some((p) => path.startsWith(p))) return null

  const segment = '/' + path.split('/')[1]
  const title = TITLES[segment]

  return (
    <div style={{
      marginTop: '-52px',
      height: '110px',
      display: 'flex',
      alignItems: 'flex-end',
      background: 'linear-gradient(135deg, #20201d 0%, #1a1a1a 55%, #1c1815 100%)',
      borderBottom: '1px solid #2e2e2e',
      position: 'relative',
      overflow: 'hidden',
    }}>
      <div style={{
        position: 'absolute',
        inset: 0,
        background: 'radial-gradient(ellipse 60% 100% at 15% 100%, rgba(200,120,42,0.16), transparent 70%)',
      }} />
      {title && (
        <div className="page-content" style={{ position: 'relative', width: '100%', paddingBottom: '18px' }}>
          <h1 style={{
            fontFamily: 'Georgia, serif',
            fontSize: 'clamp(22px, 3vw, 30px)',
            fontWeight: 700,
            color: '#eee8dc',
            margin: 0,
          }}>
            {title}
          </h1>
        </div>
      )}
    </div>
  )
}
