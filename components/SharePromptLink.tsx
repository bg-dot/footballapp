'use client'

import { useEffect, useState } from 'react'
import Link from './LocaleLink'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'

// Signed-in homepage nudge toward the composer (docs/product-review-roadmap.md
// P1 1.1's "paylaşım prompt'u"). Links to /feed?compose=1, which
// PostComposer already autofocuses on.
export default function SharePromptLink({ label }: { label: string }) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [signedIn, setSignedIn] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSignedIn(!!session))
  }, [supabase])

  if (!signedIn) return null

  return (
    <Link href="/feed?compose=1" style={{
      display: 'block',
      background: '#1e1e1e',
      border: '1px solid #2e2e2e',
      borderRadius: '8px',
      padding: '14px 18px',
      fontSize: '14px',
      fontWeight: 600,
      color: '#8a9eac',
      textDecoration: 'none',
    }}>
      {label}
    </Link>
  )
}
