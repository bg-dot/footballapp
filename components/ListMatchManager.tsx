'use client'
import { useState, useRef, useEffect } from 'react'

type MatchResult = {
  id: string
  home_team: { name: string }
  away_team: { name: string }
  home_score: number | null
  away_score: number | null
  status: string
  kickoff_at: string
  season: { competition: { name: string } }
}

export default function ListMatchManager({ listId }: { listId: string }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MatchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (query.length < 2) {
      setResults([])
      return
    }

    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      setSearching(true)
      const res = await fetch(`/api/search-matches?q=${encodeURIComponent(query)}`)
      const json = await res.json()
      setResults(json.matches ?? [])
      setSearching(false)
    }, 300)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [query])

  async function addMatch(matchId: string) {
    setAdding(matchId)
    await fetch('/api/list-match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ list_id: listId, match_id: matchId }),
    })
    setAdding(null)
    setQuery('')
    setResults([])
    // Reload to show the newly added match
    window.location.reload()
  }

  return (
    <div style={{
      background: '#1e1e1e',
      border: '1px solid #2e2e2e',
      borderRadius: '6px',
      padding: '16px 20px',
      marginBottom: '24px',
    }}>
      <div style={{ fontSize: '13px', fontWeight: 600, color: '#ddd8cc', marginBottom: '10px' }}>
        Add a match
      </div>
      <input
        type="text"
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Search by team name…"
        style={{
          width: '100%',
          background: '#161616',
          border: '1px solid #3a3a3a',
          borderRadius: '4px',
          padding: '9px 12px',
          fontSize: '14px',
          color: '#ddd8cc',
          outline: 'none',
          boxSizing: 'border-box',
        }}
      />

      {searching && (
        <div style={{ fontSize: '12px', color: '#525050', marginTop: '8px' }}>Searching…</div>
      )}

      {results.length > 0 && (
        <div style={{
          marginTop: '8px',
          border: '1px solid #2e2e2e',
          borderRadius: '4px',
          overflow: 'hidden',
        }}>
          {results.map(m => {
            const isFinished = m.status === 'finished'
            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderBottom: '1px solid #222',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '13px', color: '#ddd8cc' }}>
                    {m.home_team?.name} {isFinished ? `${m.home_score} – ${m.away_score}` : 'vs'} {m.away_team?.name}
                  </div>
                  <div style={{ fontSize: '11px', color: '#525050', marginTop: '2px' }}>
                    {m.season?.competition?.name} · {new Date(m.kickoff_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </div>
                </div>
                <button
                  onClick={() => addMatch(m.id)}
                  disabled={adding === m.id}
                  style={{
                    background: adding === m.id ? '#2d5a2b' : '#c8782a',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '3px',
                    padding: '5px 12px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: adding === m.id ? 'not-allowed' : 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {adding === m.id ? '✓ Added' : '+ Add'}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
