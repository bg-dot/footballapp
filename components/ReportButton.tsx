'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

type ReportTargetType = 'user' | 'post' | 'comment'
type Reason = 'spam' | 'harassment' | 'inappropriate' | 'other'

const REASONS: Reason[] = ['spam', 'harassment', 'inappropriate', 'other']

export type ReportButtonMessages = {
  report: string
  reportTitle: string
  reportReasonSpam: string
  reportReasonHarassment: string
  reportReasonInappropriate: string
  reportReasonOther: string
  reportDetailPlaceholder: string
  reportSubmit: string
  reportSubmitting: string
  reportSubmitted: string
  reportError: string
  reportCancel: string
}

export default function ReportButton({
  targetType,
  targetId,
  t,
}: {
  targetType: ReportTargetType
  targetId: string
  t: ReportButtonMessages
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<Reason>('spam')
  const [detail, setDetail] = useState('')
  const [status, setStatus] = useState<'idle' | 'submitting' | 'done' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [open])

  const reasonLabel: Record<Reason, string> = {
    spam: t.reportReasonSpam,
    harassment: t.reportReasonHarassment,
    inappropriate: t.reportReasonInappropriate,
    other: t.reportReasonOther,
  }

  async function submit() {
    setStatus('submitting')
    setErrorMsg(null)
    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_type: targetType,
          target_id: targetId,
          reason,
          detail: detail.trim() || undefined,
        }),
      })
      if (res.status === 401) {
        router.push('/login')
        return
      }
      const data = await res.json()
      if (!res.ok) {
        setErrorMsg(data.error ?? t.reportError)
        setStatus('error')
        return
      }
      setStatus('done')
    } catch {
      setErrorMsg(t.reportError)
      setStatus('error')
    }
  }

  if (status === 'done') {
    return <span style={{ fontSize: '12px', color: '#7dc97b' }}>{t.reportSubmitted}</span>
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
          fontSize: '13px',
          fontWeight: 600,
          color: open ? '#c8782a' : '#6a665c',
        }}
      >
        {t.report}
      </button>

      {open && (
        <div style={{
          position: 'absolute',
          bottom: '100%',
          left: 0,
          marginBottom: '8px',
          width: '260px',
          background: 'var(--surface, #1e1e1e)',
          border: '1px solid #3a3a3a',
          borderRadius: '6px',
          padding: '14px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          zIndex: 20,
        }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#ddd8cc', marginBottom: '10px' }}>
            {t.reportTitle}
          </div>
          {REASONS.map(r => (
            <label key={r} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#ccc6ba', marginBottom: '6px', cursor: 'pointer' }}>
              <input
                type="radio"
                name={`report-reason-${targetType}-${targetId}`}
                checked={reason === r}
                onChange={() => setReason(r)}
                style={{ accentColor: '#c8782a' }}
              />
              {reasonLabel[r]}
            </label>
          ))}
          <textarea
            value={detail}
            onChange={e => setDetail(e.target.value)}
            placeholder={t.reportDetailPlaceholder}
            maxLength={500}
            rows={2}
            style={{
              width: '100%',
              marginTop: '6px',
              background: '#161616',
              border: '1px solid #3a3a3a',
              borderRadius: '4px',
              padding: '8px',
              fontSize: '12px',
              color: '#ddd8cc',
              resize: 'vertical',
              boxSizing: 'border-box',
            }}
          />
          {status === 'error' && errorMsg && (
            <div style={{ fontSize: '11px', color: '#d06858', marginTop: '6px' }}>{errorMsg}</div>
          )}
          <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
            <button
              onClick={submit}
              disabled={status === 'submitting'}
              style={{
                flex: 1,
                fontSize: '12px',
                fontWeight: 600,
                color: '#fff',
                background: '#c8782a',
                border: 'none',
                borderRadius: '4px',
                padding: '7px',
                cursor: 'pointer',
                opacity: status === 'submitting' ? 0.7 : 1,
              }}
            >
              {status === 'submitting' ? t.reportSubmitting : t.reportSubmit}
            </button>
            <button
              onClick={() => setOpen(false)}
              style={{
                fontSize: '12px',
                color: '#8a8278',
                background: 'none',
                border: '1px solid #3a3a3a',
                borderRadius: '4px',
                padding: '7px 10px',
                cursor: 'pointer',
              }}
            >
              {t.reportCancel}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
