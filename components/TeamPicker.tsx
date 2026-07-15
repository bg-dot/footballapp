'use client'
import { useEffect, useRef, useState } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'

export type PickedTeam = { id: string; name: string; logo_url: string | null }

// Search-and-select for a favorite team. Emits null when cleared.
export default function TeamPicker({
  value,
  onChange,
}: {
  value: PickedTeam | null
  onChange: (team: PickedTeam | null) => void
}) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PickedTeam[]>([])
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(-1)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current)
    const q = query.trim()
    setHighlighted(-1)
    debounce.current = setTimeout(async () => {
      if (q.length < 2) {
        setResults([])
        return
      }
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      // Trigram-ranked (scripts/migrate-search-trgm.sql) — same RPC and
      // typo tolerance as the navbar SearchBox, instead of alphabetical ILIKE.
      try {
        const { data, error } = await supabase
          .rpc('search_teams', { q, max_rows: 8 })
          .abortSignal(controller.signal)
        if (error) {
          console.error('[TeamPicker] search_teams RPC failed:', error.message)
          return
        }
        setResults((data as PickedTeam[]) ?? [])
        setOpen(true)
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') console.error('[TeamPicker] search_teams request failed:', err)
      }
    }, 300)
    return () => {
      if (debounce.current) clearTimeout(debounce.current)
    }
  }, [query, supabase])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  function pick(team: PickedTeam) {
    onChange(team)
    setOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') { setOpen(false); return }
    if (!open || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlighted(h => (h + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlighted(h => (h - 1 + results.length) % results.length)
    } else if (e.key === 'Enter' && highlighted >= 0) {
      e.preventDefault()
      pick(results[highlighted])
    }
  }

  if (value) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: '10px',
        background: '#161616', border: '1px solid #3a3a3a',
        borderRadius: '4px', padding: '8px 12px',
      }}>
        {value.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value.logo_url} alt="" style={{ width: 22, height: 22, objectFit: 'contain' }} />
        )}
        <span style={{ flex: 1, fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>{value.name}</span>
        <button
          type="button"
          onClick={() => { onChange(null); setQuery('') }}
          style={{ background: 'none', border: 'none', color: '#8a8278', fontSize: '12px', cursor: 'pointer' }}
        >
          Change
        </button>
      </div>
    )
  }

  return (
    <div ref={boxRef} style={{ position: 'relative' }}>
      <input
        type="text"
        value={query}
        onChange={e => setQuery(e.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        onKeyDown={handleKeyDown}
        role="combobox"
        aria-expanded={open}
        aria-activedescendant={highlighted >= 0 ? `team-picker-item-${highlighted}` : undefined}
        placeholder="Search for your team…"
        style={{
          width: '100%', background: '#161616', border: '1px solid #3a3a3a',
          borderRadius: '4px', padding: '10px 12px', fontSize: '14px',
          color: '#ddd8cc', outline: 'none', boxSizing: 'border-box',
        }}
      />
      {open && results.length > 0 && (
        <div role="listbox" style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0,
          background: '#1e1e1e', border: '1px solid #3a3a3a', borderRadius: '4px',
          zIndex: 20, maxHeight: '240px', overflowY: 'auto',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}>
          {results.map((team, i) => (
            <button
              key={team.id}
              id={`team-picker-item-${i}`}
              role="option"
              aria-selected={i === highlighted}
              type="button"
              onClick={() => pick(team)}
              onMouseEnter={() => setHighlighted(i)}
              style={{
                display: 'flex', alignItems: 'center', gap: '10px', width: '100%',
                background: i === highlighted ? '#2a2a2a' : 'none', border: 'none', borderBottom: '1px solid #282828',
                padding: '9px 12px', cursor: 'pointer', textAlign: 'left',
              }}
            >
              {team.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={team.logo_url} alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
              )}
              <span style={{ fontSize: '13px', color: '#ddd8cc' }}>{team.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
