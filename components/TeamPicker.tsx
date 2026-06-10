'use client'
import { useEffect, useRef, useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'

export type PickedTeam = { id: string; name: string; logo_url: string | null }

// Search-and-select for a favorite team. Emits null when cleared.
export default function TeamPicker({
  value,
  onChange,
}: {
  value: PickedTeam | null
  onChange: (team: PickedTeam | null) => void
}) {
  const [supabase] = useState(() => createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  ))
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PickedTeam[]>([])
  const [open, setOpen] = useState(false)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current)
    const q = query.trim()
    debounce.current = setTimeout(async () => {
      if (q.length < 2) {
        setResults([])
        return
      }
      const { data } = await supabase
        .from('teams')
        .select('id, name, logo_url')
        .ilike('name', `%${q}%`)
        .order('name')
        .limit(8)
      setResults((data as PickedTeam[]) ?? [])
      setOpen(true)
    }, 300)
    return () => {
      if (debounce.current) clearTimeout(debounce.current)
    }
  }, [query, supabase])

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
    <div style={{ position: 'relative' }}>
      <input
        type="text"
        value={query}
        onChange={e => setQuery(e.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        placeholder="Search for your team…"
        style={{
          width: '100%', background: '#161616', border: '1px solid #3a3a3a',
          borderRadius: '4px', padding: '10px 12px', fontSize: '14px',
          color: '#ddd8cc', outline: 'none', boxSizing: 'border-box',
        }}
      />
      {open && results.length > 0 && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0,
          background: '#1e1e1e', border: '1px solid #3a3a3a', borderRadius: '4px',
          zIndex: 20, maxHeight: '240px', overflowY: 'auto',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}>
          {results.map(team => (
            <button
              key={team.id}
              type="button"
              onClick={() => { onChange(team); setOpen(false) }}
              style={{
                display: 'flex', alignItems: 'center', gap: '10px', width: '100%',
                background: 'none', border: 'none', borderBottom: '1px solid #282828',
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
