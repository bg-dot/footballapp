'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@supabase/ssr'

const buttonStyle: React.CSSProperties = {
  display: 'inline-block',
  background: '#c8782a',
  color: '#fff',
  fontSize: '15px',
  fontWeight: 600,
  padding: '12px 28px',
  borderRadius: '4px',
  textDecoration: 'none',
}

// Signed-out visitors get the signup CTA; signed-in users go to their feed
// instead of being bounced to the signup form.
export default function HeroCta() {
  const [supabase] = useState(() => createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  ))
  const [signedIn, setSignedIn] = useState<boolean | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSignedIn(!!session)
    })
  }, [supabase])

  if (signedIn) {
    return (
      <Link href="/feed" style={buttonStyle}>
        Open your feed
      </Link>
    )
  }

  // default to the signup CTA while the session check runs
  return (
    <Link href="/signup" style={buttonStyle}>
      Get started, it&apos;s free
    </Link>
  )
}
