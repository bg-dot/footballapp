'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { track } from '@/lib/analytics'

const MAX_LENGTH = 280

export type ComposerMessages = {
  placeholder: string
  composerPrompts?: string[]
  post: string
  tagMatch: string
  removeTag: string
  replyPlaceholder?: string
  reply?: string
  error?: string
  referTo?: string
  stats?: string
  lineups?: string
}

const PROMPT_ROTATION_MS = 4000

type MatchHit = {
  id: string
  home_team: { name: string } | null
  away_team: { name: string } | null
  home_score: number | null
  away_score: number | null
}

function hitLabel(m: MatchHit): string {
  const home = m.home_team?.name ?? '—'
  const away = m.away_team?.name ?? '—'
  return m.home_score !== null && m.away_score !== null
    ? `${home} ${m.home_score}–${m.away_score} ${away}`
    : `${home} vs ${away}`
}

// X-style composer at the top of the feed: 280-char take, optional match
// tag resolved through the existing /api/search-matches endpoint. Refreshes
// the (force-dynamic) feed on success so the new take appears immediately.
export default function PostComposer({
  t,
  autoFocus = false,
  parentId,
}: {
  t: ComposerMessages
  autoFocus?: boolean
  parentId?: string
}) {
  const router = useRouter()
  const [body, setBody] = useState('')
  const [tagged, setTagged] = useState<{ id: string; label: string } | null>(null)
  const [matchReference, setMatchReference] = useState<'stats' | 'lineups' | null>(null)
  const [tagQuery, setTagQuery] = useState('')
  const [tagOpen, setTagOpen] = useState(false)
  const [hits, setHits] = useState<MatchHit[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [promptIndex, setPromptIndex] = useState(0)
  const openedTracked = useRef(false)

  // Empty-composer placeholder rotates through editorial prompts (see
  // docs/product-review-roadmap.md P1 1.2) so a blank box tells the user
  // what to write, not just that they can. Top-level posts only — a reply
  // already has context (what it's replying to).
  const prompts = !parentId ? t.composerPrompts : undefined
  useEffect(() => {
    if (!prompts || prompts.length <= 1) return
    const interval = setInterval(() => {
      setPromptIndex(i => (i + 1) % prompts.length)
    }, PROMPT_ROTATION_MS)
    return () => clearInterval(interval)
  }, [prompts])
  const rotatingPlaceholder = prompts && prompts.length > 0 ? prompts[promptIndex % prompts.length] : t.placeholder

  useEffect(() => {
    const q = tagQuery.trim()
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
        setHits((data.matches ?? []).slice(0, 5))
      } catch {
        // aborted or network error — keep current state
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [tagQuery])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setTagOpen(false)
    }
    if (tagOpen) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [tagOpen])

  async function submit() {
    const text = body.trim()
    if (!text || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: text,
          match_id: parentId ? null : tagged?.id ?? null,
          parent_id: parentId ?? null,
          match_reference: parentId ? null : matchReference,
        }),
      })
      if (res.status === 401) {
        router.push('/login')
        return
      }
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setError(data?.error ?? t.error ?? 'Something went wrong')
        return
      }
      setBody('')
      setTagged(null)
      setMatchReference(null)
      setTagQuery('')
      setTagOpen(false)
      track(parentId ? 'post_replied' : 'post_created', { match_tagged: Boolean(tagged) })
      router.refresh()
    } catch {
      setError(t.error ?? 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const remaining = MAX_LENGTH - body.length
  const overLimit = remaining < 0

  return (
    <div ref={boxRef} className="post-composer" style={{
      background: '#1e1e1e',
      border: '1px solid #2e2e2e',
      borderRadius: '8px',
      padding: '14px 16px',
      marginBottom: '24px',
    }}>
      <textarea
        className="post-composer-textarea"
        autoFocus={autoFocus}
        value={body}
        onChange={e => setBody(e.target.value)}
        onFocus={() => {
          if (!openedTracked.current) {
            openedTracked.current = true
            track('composer_opened')
          }
        }}
        placeholder={parentId ? (t.replyPlaceholder ?? t.placeholder) : rotatingPlaceholder}
        rows={2}
        maxLength={MAX_LENGTH * 2}
        style={{
          width: '100%',
          background: 'transparent',
          border: 'none',
          outline: 'none',
          resize: 'vertical',
          fontSize: '14px',
          lineHeight: 1.6,
          color: '#ddd8cc',
          fontFamily: 'inherit',
          minHeight: '48px',
        }}
      />

      {!parentId && tagged ? (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
          <span style={{
            fontSize: '12px', fontWeight: 600, color: '#4fbfbf',
            background: 'rgba(79,191,191,0.1)', border: '1px solid rgba(79,191,191,0.3)',
            borderRadius: '4px', padding: '3px 8px',
          }}>
            ⚽ {tagged.label}
          </span>
          <button
            type="button"
            onClick={() => { setTagged(null); setMatchReference(null) }}
            style={{ background: 'none', border: 'none', color: '#6a665c', fontSize: '12px', cursor: 'pointer', padding: 0 }}
          >
            {t.removeTag}
          </button>
        </div>
      ) : tagOpen ? (
        <div style={{ position: 'relative', marginTop: '8px' }}>
          <input
            type="text"
            value={tagQuery}
            onChange={e => setTagQuery(e.target.value)}
            placeholder={t.tagMatch}
            autoFocus
            style={{
              width: '100%', maxWidth: '340px',
              background: '#161616', border: '1px solid #3a3a3a', borderRadius: '4px',
              padding: '6px 10px', fontSize: '13px', color: '#ddd8cc', outline: 'none',
            }}
          />
          {hits.length > 0 && (
            <div style={{
              position: 'absolute', top: 'calc(100% + 4px)', left: 0,
              width: '100%', maxWidth: '340px',
              background: '#1e1e1e', border: '1px solid #3a3a3a', borderRadius: '4px',
              zIndex: 30, boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            }}>
              {hits.map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => { setTagged({ id: m.id, label: hitLabel(m) }); setMatchReference(null); setTagOpen(false); track('match_tagged') }}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left',
                    background: 'none', border: 'none', borderBottom: '1px solid #282828',
                    padding: '8px 10px', fontSize: '13px', color: '#ddd8cc', cursor: 'pointer',
                  }}
                >
                  {hitLabel(m)}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tagged && !parentId && (
        <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
          <legend style={{ fontSize: '11px', color: '#8a8278', marginBottom: '7px' }}>
            {t.referTo ?? 'Reference a match section'}
          </legend>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {([
              ['stats', t.stats ?? 'Statistics'],
              ['lineups', t.lineups ?? 'Lineups'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={matchReference === value}
                onClick={() => setMatchReference(current => current === value ? null : value)}
                style={{
                  border: matchReference === value ? '1px solid #4fbfbf' : '1px solid #3a3a3a',
                  background: matchReference === value ? 'rgba(79,191,191,0.12)' : '#181818',
                  color: matchReference === value ? '#79d4d1' : '#8a8278',
                  borderRadius: '999px',
                  padding: '5px 10px',
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                {value === 'stats' ? '▥' : '☷'} {label}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="post-composer-actions" style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '10px' }}>
        {!parentId && !tagged && !tagOpen && (
          <button
            type="button"
            onClick={() => setTagOpen(true)}
            style={{ background: 'none', border: 'none', color: '#4fbfbf', fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
          >
            ⚽ {t.tagMatch}
          </button>
        )}
        <span style={{ marginLeft: 'auto', fontSize: '12px', color: overLimit ? '#e8112d' : remaining <= 30 ? '#c8a040' : '#525050' }}>
          {remaining}
        </span>
        <button
          type="button"
          onClick={submit}
          disabled={busy || !body.trim() || overLimit}
          style={{
            background: busy || !body.trim() || overLimit ? '#3a3a3a' : '#c8782a',
            color: busy || !body.trim() || overLimit ? '#6a665c' : '#1a1a1a',
            border: 'none', borderRadius: '4px',
            padding: '7px 18px', fontSize: '13px', fontWeight: 700,
            cursor: busy || !body.trim() || overLimit ? 'default' : 'pointer',
          }}
        >
          {parentId ? (t.reply ?? t.post) : t.post}
        </button>
      </div>

      {error && (
        <div style={{ marginTop: '8px', fontSize: '12px', color: '#e8112d' }}>{error}</div>
      )}
    </div>
  )
}
