'use client'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from '@/components/LocaleLink'
import { useLocaleHref } from '@/lib/i18n/client'
import { track } from '@/lib/analytics'

const inputStyle: React.CSSProperties = {
  width: '100%',
  background: '#161616',
  border: '1px solid #3a3a3a',
  borderRadius: '4px',
  padding: '10px 12px',
  fontSize: '14px',
  color: '#ddd8cc',
  outline: 'none',
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '11px',
  color: '#8a8278',
  fontWeight: 700,
  marginBottom: '6px',
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  )
}


export type SignupLabels = {
  title: string
  google: string
  redirecting: string
  orEmail: string
  username: string
  email: string
  password: string
  passwordHint: string
  creating: string
  create: string
  haveAccount: string
  signIn: string
  failed: string
  usernameRequirements: string
  passwordRequirements: string
}

export default function SignupClient({ labels }: { labels: SignupLabels }) {
  const router = useRouter()
  const localeHref = useLocaleHref()
  const [supabase] = useState(createSupabaseBrowserClient)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [oauthLoading, setOauthLoading] = useState(false)

  // Already signed in? This page is not for you
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) router.replace(localeHref('/'))
    })
  }, [supabase, router, localeHref])

  useEffect(() => { track('signup_started') }, [])

  async function handleGoogle() {
    setOauthLoading(true)
    setError(null)
    const redirectTo = `${window.location.origin}/auth/callback`
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
    if (error) {
      setError(error.message)
      setOauthLoading(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const normalizedUsername = username.trim()
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(normalizedUsername)) {
      setError(labels.usernameRequirements)
      return
    }
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}/.test(password)) {
      setError(labels.passwordRequirements)
      return
    }
    setLoading(true)

    const { data, error: signUpError } = await supabase.auth.signUp({ email, password })
    if (signUpError || !data.user) {
      setError(signUpError?.message ?? labels.failed)
      setLoading(false)
      return
    }

    const { error: insertError } = await supabase
      .from('users')
      .insert({ id: data.user.id, username: normalizedUsername })

    if (insertError) {
      setError(insertError.message)
      setLoading(false)
      return
    }

    // Match the OAuth signup path (auth/callback/route.ts) instead of
    // dropping straight to '/' — every new account goes through profile
    // setup + the welcome flow (follow suggestions, first log) the same way.
    router.push(localeHref('/setup-profile'))
    router.refresh()
  }

  return (
    <div style={{
      minHeight: 'calc(100vh - 120px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px 20px',
    }}>
      <div style={{ width: '100%', maxWidth: '380px' }}>
        <h1 style={{
          fontFamily: 'Georgia, serif',
          fontSize: '22px',
          fontWeight: 700,
          color: '#eee8dc',
          marginBottom: '28px',
          textAlign: 'center',
        }}>
          {labels.title}
        </h1>

        <div style={{
          background: '#222',
          border: '1px solid #2e2e2e',
          borderRadius: '6px',
          padding: '28px 32px',
        }}>
          {error && (
            <div style={{
              background: 'rgba(168,52,40,0.15)',
              border: '1px solid rgba(168,52,40,0.35)',
              color: '#d06858',
              padding: '10px 14px',
              borderRadius: '4px',
              marginBottom: '20px',
              fontSize: '13px',
            }}>
              {error}
            </div>
          )}

          {/* OAuth buttons */}
          <div style={{ marginBottom: '20px' }}>
            <button
              type="button"
              onClick={handleGoogle}
              disabled={oauthLoading}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                width: '100%',
                background: '#fff',
                color: '#1a1a1a',
                border: '1px solid #dadce0',
                borderRadius: '4px',
                padding: '10px',
                fontSize: '14px',
                fontWeight: 500,
                cursor: oauthLoading ? 'not-allowed' : 'pointer',
                opacity: oauthLoading ? 0.7 : 1,
                transition: 'opacity 0.1s',
              }}
            >
              <GoogleIcon />
              {oauthLoading ? labels.redirecting : labels.google}
            </button>
          </div>

          {/* Divider */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
            <div style={{ flex: 1, height: '1px', background: '#2e2e2e' }} />
            <span style={{ fontSize: '12px', color: '#525050' }}>{labels.orEmail}</span>
            <div style={{ flex: 1, height: '1px', background: '#2e2e2e' }} />
          </div>

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '16px' }}>
              <label style={labelStyle}>{labels.username}</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                required
                minLength={3}
                maxLength={30}
                autoComplete="username"
                placeholder="e.g. kerem_utd"
                style={{ ...inputStyle, color: username ? '#ddd8cc' : '#525050' }}
              />
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={labelStyle}>{labels.email}</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                autoComplete="email"
                style={inputStyle}
              />
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={labelStyle}>{labels.password}</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                minLength={6}
                pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*\\d).{6,}"
                title={labels.passwordRequirements}
                autoComplete="new-password"
                style={inputStyle}
              />
              <div style={{ fontSize: '11px', color: '#525050', marginTop: '5px' }}>
                {labels.passwordHint}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || oauthLoading}
              style={{
                width: '100%',
                background: '#c8782a',
                color: '#fff',
                border: 'none',
                borderRadius: '4px',
                padding: '11px',
                fontSize: '14px',
                fontWeight: 600,
                cursor: loading || oauthLoading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.7 : 1,
                transition: 'background 0.1s',
              }}
            >
              {loading ? labels.creating : labels.create}
            </button>
          </form>
        </div>

        <div style={{ textAlign: 'center', marginTop: '20px', fontSize: '13px', color: '#8a8278' }}>
          {labels.haveAccount}{' '}
          <Link href="/login" style={{ color: '#c8782a', fontWeight: 600 }}>
            {labels.signIn}
          </Link>
        </div>
      </div>
    </div>
  )
}
