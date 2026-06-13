'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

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
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Suggestions>(EMPTY)
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setResults(EMPTY)
      setOpen(false)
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
    router.push(href)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const q = query.trim()
    if (q) go(`/search?q=${encodeURIComponent(q)}`)
  }

  const hasResults =
    results.teams.length > 0 || results.competitions.length > 0 ||
    results.users.length > 0 || results.players.length > 0 || results.matches.length > 0

  const rowStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: '10px',
    width: '100%', padding: '8px 12px', fontSize: '13px',
    color: '#ddd8cc', background: 'none', border: 'none',
    cursor: 'pointer', textAlign: 'left',
  }
  const headingStyle: React.CSSProperties = {
    padding: '8px 12px 4px', fontSize: '10px', fontWeight: 700,
    textTransform: 'uppercase', letterSpacing: '0.08em', color: '#6a645c',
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
            if (query.trim().length >= 2 && hasResults) setOpen(true)
          }}
          onBlur={e => { e.currentTarget.style.borderColor = '#2e2e2e' }}
          onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
          placeholder="Search teams, players…"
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

      {open && hasResults && (
        <div style={{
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
          {results.teams.length > 0 && (
            <div>
              <div style={headingStyle}>Teams</div>
              {results.teams.map(t => (
                <button key={t.id} onClick={() => go(`/search?q=${encodeURIComponent(t.name)}`)} style={rowStyle}
                  onMouseEnter={e => { e.currentTarget.style.background = '#2a2a2a' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'none' }}>
                  {t.logo_url
                    ? <img src={t.logo_url} alt="" style={{ width: 18, height: 18, objectFit: 'contain', flexShrink: 0 }} />
                    : <span style={{ width: 18, flexShrink: 0 }} />}
                  <span style={{ fontWeight: 500 }}>{t.name}</span>
                </button>
              ))}
            </div>
          )}

          {results.players.length > 0 && (
            <div style={{ borderTop: results.teams.length > 0 ? '1px solid #2a2a2a' : undefined }}>
              <div style={headingStyle}>Players</div>
              {results.players.map(p => (
                <button key={p.slug} onClick={() => go(`/players/${p.slug}`)} style={rowStyle}
                  onMouseEnter={e => { e.currentTarget.style.background = '#2a2a2a' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'none' }}>
                  {p.current_team?.logo_url
                    ? <img src={p.current_team.logo_url} alt="" style={{ width: 18, height: 18, objectFit: 'contain', flexShrink: 0 }} />
                    : <span style={{ width: 18, flexShrink: 0 }} />}
                  <span style={{ fontWeight: 500 }}>{p.name}</span>
                  {p.current_team?.name && (
                    <span style={{ color: '#6a645c', fontSize: '11px', marginLeft: 'auto', paddingLeft: '8px' }}>{p.current_team.name}</span>
                  )}
                </button>
              ))}
            </div>
          )}

          {results.competitions.length > 0 && (
            <div style={{ borderTop: '1px solid #2a2a2a' }}>
              <div style={headingStyle}>Competitions</div>
              {results.competitions.map(c => (
                <button key={c.slug} onClick={() => go(`/leagues/${c.slug}`)} style={rowStyle}
                  onMouseEnter={e => { e.currentTarget.style.background = '#2a2a2a' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'none' }}>
                  {c.logo_url
                    ? <img src={c.logo_url} alt="" style={{ width: 18, height: 18, objectFit: 'contain', flexShrink: 0 }} />
                    : <span style={{ width: 18, flexShrink: 0 }} />}
                  <span style={{ fontWeight: 500 }}>{c.name}</span>
                </button>
              ))}
            </div>
          )}

          {results.matches.length > 0 && (
            <div style={{ borderTop: '1px solid #2a2a2a' }}>
              <div style={headingStyle}>Matches</div>
              {results.matches.map(m => {
                const played = m.status === 'finished' || m.status === 'live' || m.status === 'halftime'
                return (
                  <button key={m.id} onClick={() => go(`/match/${m.id}`)} style={{ ...rowStyle, display: 'block' }}
                    onMouseEnter={e => { e.currentTarget.style.background = '#2a2a2a' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'none' }}>
                    <div style={{ fontWeight: 500 }}>
                      {m.home_team?.name}
                      <span style={{ color: played ? '#eee8dc' : '#6a645c', fontWeight: played ? 700 : 400, padding: '0 6px' }}>
                        {played ? `${m.home_score} – ${m.away_score}` : 'vs'}
                      </span>
                      {m.away_team?.name}
                    </div>
                    <div style={{ fontSize: '11px', color: '#6a645c', marginTop: '2px' }}>
                      {m.season?.competition?.name}
                      {' · '}
                      {new Date(m.kickoff_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {results.users.length > 0 && (
            <div style={{ borderTop: '1px solid #2a2a2a' }}>
              <div style={headingStyle}>Members</div>
              {results.users.map(u => (
                <button key={u.username} onClick={() => go(`/members/${u.username}`)} style={rowStyle}
                  onMouseEnter={e => { e.currentTarget.style.background = '#2a2a2a' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'none' }}>
                  {u.avatar_url
                    ? <img src={u.avatar_url} alt="" style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    : <span style={{
                        width: 18, height: 18, borderRadius: '50%', background: '#3a3a3a',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '9px', color: '#8a8278', flexShrink: 0,
                      }}>{u.username[0].toUpperCase()}</span>}
                  <span style={{ fontWeight: 500, color: '#c8946a' }}>{u.username}</span>
                </button>
              ))}
            </div>
          )}

          <button onClick={() => go(`/search?q=${encodeURIComponent(query.trim())}`)} style={{
            ...rowStyle,
            borderTop: '1px solid #2a2a2a',
            color: '#c8782a',
            fontSize: '12px',
            fontWeight: 600,
          }}
            onMouseEnter={e => { e.currentTarget.style.background = '#2a2a2a' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'none' }}>
            See all results for “{query.trim()}”
          </button>
        </div>
      )}
    </div>
  )
}
