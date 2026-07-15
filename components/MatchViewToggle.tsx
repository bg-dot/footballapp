'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'

// Sticks across visits via a plain cookie (no account setting needed) while
// staying a normal, shareable/bookmarkable ?view= URL param — matches how
// every other filter on this page (status, competition, week) already works.
export default function MatchViewToggle({ view }: { view: 'list' | 'grid' }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  function setView(next: 'list' | 'grid') {
    document.cookie = `matches_view=${next}; path=/; max-age=31536000; SameSite=Lax`
    const params = new URLSearchParams(searchParams.toString())
    if (next === 'list') params.delete('view')
    else params.set('view', next)
    const qs = params.toString()
    router.push(`${pathname}${qs ? '?' + qs : ''}`)
  }

  const btnStyle = (active: boolean): React.CSSProperties => ({
    background: active ? 'var(--orange)' : 'transparent',
    color: active ? '#fff' : 'var(--text2)',
    border: `1px solid ${active ? 'transparent' : 'var(--border)'}`,
    borderRadius: '4px',
    padding: '4px 10px',
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer',
  })

  return (
    <div style={{ display: 'flex', gap: '4px' }}>
      <button type="button" onClick={() => setView('list')} aria-pressed={view === 'list'} style={btnStyle(view === 'list')}>
        List
      </button>
      <button type="button" onClick={() => setView('grid')} aria-pressed={view === 'grid'} style={btnStyle(view === 'grid')}>
        Grid
      </button>
    </div>
  )
}
