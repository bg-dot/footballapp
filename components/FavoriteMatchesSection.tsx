'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import MatchPosterCard from './MatchPosterCard'
import type { MatchRowData } from './MatchRow'
import type { MatchStats } from '@/lib/match-stats'

const MAX_FAVORITES = 4

type MatchHit = MatchRowData

function hitLabel(m: MatchHit): string {
  const home = m.home_team?.name ?? '—'
  const away = m.away_team?.name ?? '—'
  return m.home_score !== null && m.away_score !== null
    ? `${home} ${m.home_score}–${m.away_score} ${away}`
    : `${home} vs ${away}`
}

// Letterboxd's defining profile feature: up to 4 pinned matches shown as
// posters above everything else. Read-only for visitors; the owner gets an
// edit affordance that reuses PostComposer's debounced /api/search-matches
// idiom to pick matches, then PUTs the full ordered set to
// /api/favorite-matches on save.
export default function FavoriteMatchesSection({
  favorites: initialFavorites,
  statsMap,
  isOwn,
  locale,
}: {
  favorites: MatchRowData[]
  statsMap: Record<string, MatchStats>
  isOwn: boolean
  locale: string
}) {
  const router = useRouter()
  const tr = locale === 'tr'
  const [editing, setEditing] = useState(false)
  const [favorites, setFavorites] = useState(initialFavorites)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<MatchHit[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setHits([])
      return
    }
    const timer = setTimeout(async () => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      try {
        const res = await fetch(`/api/search-matches?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        if (!res.ok) return
        const data = await res.json()
        setHits((data.matches ?? []).slice(0, 8))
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

  function addMatch(m: MatchHit) {
    if (favorites.length >= MAX_FAVORITES || favorites.some(f => f.id === m.id)) return
    setFavorites([...favorites, m])
    setQuery('')
    setHits([])
    setOpen(false)
  }

  function removeMatch(id: string) {
    setFavorites(favorites.filter(f => f.id !== id))
  }

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/favorite-matches', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match_ids: favorites.map(f => f.id) }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setError(data?.error ?? (tr ? 'Bir şeyler ters gitti' : 'Something went wrong'))
        return
      }
      setEditing(false)
      router.refresh()
    } catch {
      setError(tr ? 'Bir şeyler ters gitti' : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  function cancel() {
    setFavorites(initialFavorites)
    setEditing(false)
    setError(null)
    setQuery('')
    setHits([])
    setOpen(false)
  }

  if (!isOwn && favorites.length === 0) return null

  return (
    <div style={{ marginBottom: '40px' }} ref={boxRef}>
      <div className="section-header" style={{ marginBottom: '16px' }}>
        <span className="font-display" style={{ fontSize: '16px', fontWeight: 700, color: '#eee8dc' }}>
          {tr ? 'Favori maçlar' : 'Favorite matches'}
        </span>
        {isOwn && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            style={{
              background: 'none', border: '1px solid #3a3a3a', borderRadius: '3px',
              color: '#8a8278', fontSize: '11px', padding: '3px 8px', cursor: 'pointer',
            }}
          >
            {tr ? 'Düzenle' : 'Edit'}
          </button>
        )}
      </div>

      {favorites.length === 0 && !editing ? (
        <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>
          {tr ? 'Henüz favori maç seçilmedi.' : "No favorite matches pinned yet."}
        </div>
      ) : (
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
          gap: '12px', maxWidth: '720px',
        }}>
          {favorites.map(m => (
            <div key={m.id} style={{ position: 'relative' }}>
              <MatchPosterCard match={m} stats={statsMap[m.id]} />
              {editing && (
                <button
                  type="button"
                  onClick={() => removeMatch(m.id)}
                  aria-label={tr ? 'Kaldır' : 'Remove'}
                  style={{
                    position: 'absolute', top: '6px', right: '6px', zIndex: 5,
                    width: '22px', height: '22px', borderRadius: '50%',
                    background: 'rgba(0,0,0,0.7)', color: '#eee8dc', border: 'none',
                    fontSize: '13px', cursor: 'pointer', lineHeight: 1,
                  }}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div style={{ marginTop: '12px' }}>
          {favorites.length < MAX_FAVORITES && (
            <div style={{ position: 'relative', maxWidth: '340px' }}>
              <input
                type="text"
                value={query}
                onChange={e => { setQuery(e.target.value); setOpen(true) }}
                onFocus={() => setOpen(true)}
                placeholder={tr ? 'Maç ekle…' : 'Add a match…'}
                style={{
                  width: '100%', background: '#161616', border: '1px solid #3a3a3a',
                  borderRadius: '4px', padding: '7px 10px', fontSize: '13px',
                  color: '#ddd8cc', outline: 'none',
                }}
              />
              {open && hits.length > 0 && (
                <div style={{
                  position: 'absolute', top: 'calc(100% + 4px)', left: 0, width: '100%',
                  background: '#1e1e1e', border: '1px solid #3a3a3a', borderRadius: '4px',
                  zIndex: 30, boxShadow: '0 8px 24px rgba(0,0,0,0.5)', maxHeight: '260px', overflowY: 'auto',
                }}>
                  {hits.filter(m => !favorites.some(f => f.id === m.id)).map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => addMatch(m)}
                      style={{
                        display: 'block', width: '100%', textAlign: 'left', background: 'none',
                        border: 'none', borderBottom: '1px solid #282828', padding: '8px 10px',
                        fontSize: '13px', color: '#ddd8cc', cursor: 'pointer',
                      }}
                    >
                      {hitLabel(m)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
            <button
              type="button"
              onClick={save}
              disabled={busy}
              style={{
                background: busy ? '#3a3a3a' : '#c8782a', color: busy ? '#6a665c' : '#1a1a1a',
                border: 'none', borderRadius: '4px', padding: '7px 16px', fontSize: '13px',
                fontWeight: 700, cursor: busy ? 'default' : 'pointer',
              }}
            >
              {tr ? 'Kaydet' : 'Save'}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={busy}
              style={{
                background: 'none', color: '#8a8278', border: '1px solid #3a3a3a',
                borderRadius: '4px', padding: '7px 16px', fontSize: '13px', cursor: 'pointer',
              }}
            >
              {tr ? 'Vazgeç' : 'Cancel'}
            </button>
          </div>

          {error && <div style={{ marginTop: '8px', fontSize: '12px', color: '#e8112d' }}>{error}</div>}
        </div>
      )}
    </div>
  )
}
