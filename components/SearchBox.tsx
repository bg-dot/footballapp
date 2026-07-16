'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useMessages } from '@/lib/i18n/client'
import { localeHref } from '@/lib/i18n/config'

type Suggestions = {
  teams: { id: string; name: string; logo_url: string | null }[]
  competitions: { name: string; slug: string; logo_url: string | null }[]
  users: { username: string; avatar_url: string | null }[]
  players: { name: string; slug: string; current_team: { name: string; logo_url: string | null } | null }[]
  matches: {
    id: string
    home_score: number | null
    away_score: number | null
    status: string
    kickoff_at: string
    home_team: { name: string } | null
    away_team: { name: string } | null
    season: { competition: { name: string } | null } | null
  }[]
}

const EMPTY: Suggestions = { teams: [], competitions: [], users: [], players: [], matches: [] }

export default function SearchBox({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  const router = useRouter()
  const locale = useLocale()
  const { search } = useMessages()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Suggestions>(EMPTY)
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [highlighted, setHighlighted] = useState(-1)
  const boxRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const q = query.trim()
    setHighlighted(-1)
    if (q.length < 2) {
      setResults(EMPTY)
      setOpen(false)
      setLoaded(false)
      return
    }
    const timer = setTimeout(async () => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      try {
        const res = await fetch(`/api/search-suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        if (!res.ok) return
        const data: Suggestions = await res.json()
        setResults(data)
        setLoaded(true)
        setOpen(true)
      } catch {
        // aborted or network error — keep current state
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  function go(href: string) {
    setOpen(false)
    setQuery('')
    onNavigate?.()
    router.push(localeHref(locale, href))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const q = query.trim()
    if (q) go(`/search?q=${encodeURIComponent(q)}`)
  }

  const hasResults =
    results.teams.length > 0 || results.competitions.length > 0 ||
    results.users.length > 0 || results.players.length > 0 || results.matches.length > 0

  // Flat, render-order list of every keyboard-navigable action (rows +
  // the trailing "See all results" link), so ArrowUp/ArrowDown/Enter can
  // move through categories without tracking per-section state.
  const teamsStart = 0
  const playersStart = teamsStart + results.teams.length
  const compsStart = playersStart + results.players.length
  const matchesStart = compsStart + results.competitions.length
  const usersStart = matchesStart + results.matches.length
  const seeAllIndex = usersStart + results.users.length
  const totalItems = seeAllIndex + 1

  function rowStyle(index: number): React.CSSProperties {
    return {
      display: 'flex', alignItems: 'center', gap: '10px',
      width: '100%', padding: '8px 12px', fontSize: '13px',
      color: '#ddd8cc', background: index === highlighted ? '#2a2a2a' : 'none', border: 'none',
      cursor: 'pointer', textAlign: 'left',
    }
  }
  const headingStyle: React.CSSProperties = {
    padding: '8px 12px 4px', fontSize: '10px', fontWeight: 700,
    textTransform: 'uppercase', letterSpacing: '0.08em', color: '#6a645c',
  }

  function activate(index: number) {
    if (index === seeAllIndex) { go(`/search?q=${encodeURIComponent(query.trim())}`); return }
    let i = index
    if (i < playersStart) { go(`/search?q=${encodeURIComponent(results.teams[i].name)}`); return }
    i -= playersStart
    if (i < results.players.length) { go(`/players/${results.players[i].slug}`); return }
    i -= results.players.length
    if (i < results.competitions.length) { go(`/leagues/${results.competitions[i].slug}`); return }
    i -= results.competitions.length
    if (i < results.matches.length) { go(`/match/${results.matches[i].id}`); return }
    i -= results.matches.length
    if (i < results.users.length) { go(`/members/${results.users[i].username}`); return }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') { setOpen(false); return }
    if (!open || totalItems === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlighted(h => (h + 1) % totalItems)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlighted(h => (h - 1 + totalItems) % totalItems)
    } else if (e.key === 'Enter' && highlighted >= 0) {
      e.preventDefault()
      activate(highlighted)
    }
  }

  return (
    <div ref={boxRef} style={{ position: 'relative', width: mobile ? '100%' : '200px' }}>
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onFocus={e => {
            e.currentTarget.style.borderColor = '#4a4a4a'
            if (query.trim().length >= 2 && loaded) setOpen(true)
          }}
          onBlur={e => { e.currentTarget.style.borderColor = '#2e2e2e' }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={open ? 'global-search-results' : undefined}
          aria-activedescendant={highlighted >= 0 ? `search-item-${highlighted}` : undefined}
          placeholder={search.placeholder}
          style={{
            width: '100%',
            background: '#1e1e1e',
            border: '1px solid #2e2e2e',
            borderRadius: mobile ? '4px' : '3px',
            padding: mobile ? '8px 12px' : '5px 12px',
            fontSize: mobile ? '14px' : '13px',
            color: '#ddd8cc',
            outline: 'none',
            transition: 'border-color 0.15s',
          }}
        />
      </form>

      {open && loaded && (
        <div id="global-search-results" role="listbox" style={{
          position: 'absolute',
          top: 'calc(100% + 6px)',
          left: 0,
          right: mobile ? 0 : undefined,
          width: mobile ? '100%' : '320px',
          maxHeight: '70vh',
          overflowY: 'auto',
          background: '#1e1e1e',
          border: '1px solid #3a3a3a',
          borderRadius: '6px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          zIndex: 100,
        }}>
          {!hasResults && (
            <div style={{ padding: '14px 12px', fontSize: '13px', color: '#6a645c', fontStyle: 'italic' }}>
              {search.noResults.replace('{query}', query.trim())}
            </div>
          )}

          {results.teams.length > 0 && (
            <div>
              <div style={headingStyle}>{search.teams}</div>
              {results.teams.map((t, i) => {
                const index = teamsStart + i
                return (
                  <button key={t.id} id={`search-item-${index}`} role="option" aria-selected={index === highlighted} onClick={() => activate(index)} style={rowStyle(index)}
                    onMouseEnter={() => setHighlighted(index)} onMouseLeave={() => setHighlighted(-1)}>
                    {t.logo_url
                      ? <img src={t.logo_url} alt="" style={{ width: 18, height: 18, objectFit: 'contain', flexShrink: 0 }} />
                      : <span style={{ width: 18, flexShrink: 0 }} />}
                    <span style={{ fontWeight: 500 }}>{t.name}</span>
                  </button>
                )
              })}
            </div>
          )}

          {results.players.length > 0 && (
            <div style={{ borderTop: results.teams.length > 0 ? '1px solid #2a2a2a' : undefined }}>
              <div style={headingStyle}>{search.players}</div>
              {results.players.map((p, i) => {
                const index = playersStart + i
                return (
                  <button key={p.slug} id={`search-item-${index}`} role="option" aria-selected={index === highlighted} onClick={() => activate(index)} style={rowStyle(index)}
                    onMouseEnter={() => setHighlighted(index)} onMouseLeave={() => setHighlighted(-1)}>
                    {p.current_team?.logo_url
                      ? <img src={p.current_team.logo_url} alt="" style={{ width: 18, height: 18, objectFit: 'contain', flexShrink: 0 }} />
                      : <span style={{ width: 18, flexShrink: 0 }} />}
                    <span style={{ fontWeight: 500 }}>{p.name}</span>
                    {p.current_team?.name && (
                      <span style={{ color: '#6a645c', fontSize: '11px', marginLeft: 'auto', paddingLeft: '8px' }}>{p.current_team.name}</span>
                    )}
                  </button>
                )
              })}
            </div>
          )}

          {results.competitions.length > 0 && (
            <div style={{ borderTop: '1px solid #2a2a2a' }}>
              <div style={headingStyle}>{search.competitions}</div>
              {results.competitions.map((c, i) => {
                const index = compsStart + i
                return (
                  <button key={c.slug} id={`search-item-${index}`} role="option" aria-selected={index === highlighted} onClick={() => activate(index)} style={rowStyle(index)}
                    onMouseEnter={() => setHighlighted(index)} onMouseLeave={() => setHighlighted(-1)}>
                    {c.logo_url
                      ? <img src={c.logo_url} alt="" style={{ width: 18, height: 18, objectFit: 'contain', flexShrink: 0 }} />
                      : <span style={{ width: 18, flexShrink: 0 }} />}
                    <span style={{ fontWeight: 500 }}>{c.name}</span>
                  </button>
                )
              })}
            </div>
          )}

          {results.matches.length > 0 && (
            <div style={{ borderTop: '1px solid #2a2a2a' }}>
              <div style={headingStyle}>{search.matches}</div>
              {results.matches.map((m, i) => {
                const index = matchesStart + i
                const played = m.status === 'finished' || m.status === 'live' || m.status === 'halftime'
                return (
                  <button key={m.id} id={`search-item-${index}`} role="option" aria-selected={index === highlighted} onClick={() => activate(index)} style={{ ...rowStyle(index), display: 'block' }}
                    onMouseEnter={() => setHighlighted(index)} onMouseLeave={() => setHighlighted(-1)}>
                    <div style={{ fontWeight: 500 }}>
                      {m.home_team?.name}
                      <span style={{ color: played ? '#eee8dc' : '#6a645c', fontWeight: played ? 700 : 400, padding: '0 6px' }}>
                        {played ? `${m.home_score} – ${m.away_score}` : search.versus}
                      </span>
                      {m.away_team?.name}
                    </div>
                    <div style={{ fontSize: '11px', color: '#6a645c', marginTop: '2px' }}>
                      {m.season?.competition?.name}
                      {' · '}
                      {new Date(m.kickoff_at).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {results.users.length > 0 && (
            <div style={{ borderTop: '1px solid #2a2a2a' }}>
              <div style={headingStyle}>{search.members}</div>
              {results.users.map((u, i) => {
                const index = usersStart + i
                return (
                  <button key={u.username} id={`search-item-${index}`} role="option" aria-selected={index === highlighted} onClick={() => activate(index)} style={rowStyle(index)}
                    onMouseEnter={() => setHighlighted(index)} onMouseLeave={() => setHighlighted(-1)}>
                    {u.avatar_url
                      ? <img src={u.avatar_url} alt="" style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                      : <span style={{
                          width: 18, height: 18, borderRadius: '50%', background: '#3a3a3a',
                          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '9px', color: '#8a8278', flexShrink: 0,
                        }}>{u.username[0].toUpperCase()}</span>}
                    <span style={{ fontWeight: 500, color: '#c8946a' }}>{u.username}</span>
                  </button>
                )
              })}
            </div>
          )}

          <button id={`search-item-${seeAllIndex}`} role="option" aria-selected={seeAllIndex === highlighted} onClick={() => activate(seeAllIndex)} style={{
            ...rowStyle(seeAllIndex),
            borderTop: '1px solid #2a2a2a',
            color: '#c8782a',
            fontSize: '12px',
            fontWeight: 600,
          }}
            onMouseEnter={() => setHighlighted(seeAllIndex)} onMouseLeave={() => setHighlighted(-1)}>
            {search.seeAll.replace('{query}', query.trim())}
          </button>
        </div>
      )}
    </div>
  )
}
