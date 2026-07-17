'use client'

import { useState } from 'react'
import { track } from '@/lib/analytics'

// Small share affordance used on match pages, profiles and lists.
// navigator.share where available (mobile), clipboard copy elsewhere.
// `path` is app-relative ("/match/123") — resolved against the current origin
// so it works on previews and production alike.
export default function ShareButton({
  path,
  title,
  text,
  surface,
  label = 'Share',
  copiedLabel = 'Copied!',
  variant = 'button',
}: {
  path: string
  title?: string
  text?: string
  surface: string
  label?: string
  copiedLabel?: string
  variant?: 'button' | 'text'
}) {
  const [copied, setCopied] = useState(false)

  async function share() {
    const url = `${location.origin}${path}`
    track('share_clicked', { surface })
    try {
      if (navigator.share) {
        await navigator.share({ url, title, text })
        return
      }
    } catch {
      // user closed the share sheet — fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard unavailable */ }
  }

  return (
    <button
      onClick={share}
      title={label}
      aria-label={label}
      style={{
        background: 'transparent',
        color: '#8a8278',
        border: variant === 'text' ? 'none' : '1px solid #3a3a3a',
        borderRadius: '6px',
        padding: variant === 'text' ? 0 : '6px 14px',
        fontSize: variant === 'text' ? '13px' : '12px',
        fontWeight: 700,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
      }}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
        <line x1="8.6" y1="10.5" x2="15.4" y2="6.5" /><line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
      </svg>
      {copied ? copiedLabel : label}
    </button>
  )
}
