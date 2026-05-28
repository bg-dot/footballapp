'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'

export default function Navbar() {
  const path = usePathname()
  const router = useRouter()
  const [username, setUsername] = useState<string | null | undefined>(undefined)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [supabase] = useState(() =>
    createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
  )

  useEffect(() => {
    async function loadUser(userId: string) {
      const { data } = await supabase
        .from('users')
        .select('username, avatar_url')
        .eq('id', userId)
        .single()
      setUsername(data?.username ?? null)
      setAvatarUrl(data?.avatar_url ?? null)
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) loadUser(session.user.id)
      else setUsername(null)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) loadUser(session.user.id)
      else setUsername(null)
    })

    return () => subscription.unsubscribe()
  }, [supabase])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    if (menuOpen) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [menuOpen])

  async function handleSignOut() {
    setMenuOpen(false)
    await supabase.auth.signOut()
    router.push('/')
    router.refresh()
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    const q = searchQuery.trim()
    if (q) {
      router.push(`/search?q=${encodeURIComponent(q)}`)
      setSearchQuery('')
    }
  }

  const links = [
    { href: '/matches', label: 'Matches' },
    { href: '/leagues', label: 'Leagues' },
    { href: '/members', label: 'Members' },
    { href: '/lists', label: 'Lists' },
  ]

  return (
    <header style={{
      background: '#141414',
      borderBottom: '1px solid #2e2e2e',
      position: 'sticky',
      top: 0,
      zIndex: 50,
    }}>
      <div className="container" style={{
        display: 'flex',
        alignItems: 'center',
        height: '52px',
        gap: '24px',
      }}>

        <Link href="/" style={{
          fontFamily: 'Georgia, serif',
          fontSize: '17px',
          fontWeight: 700,
          color: '#e8e0d8',
          letterSpacing: '0.01em',
          flexShrink: 0,
        }}>
          90+{' '}<span style={{ color: '#a06840' }}>Archive</span>
        </Link>

        <nav style={{ display: 'flex', gap: '4px' }}>
          {links.map(({ href, label }) => (
            <Link key={href} href={href} style={{
              fontSize: '13px',
              fontWeight: 400,
              color: path === href ? '#e8e0d8' : '#6a6260',
              padding: '4px 10px',
              borderRadius: '3px',
              background: path === href ? '#2a2a2a' : 'transparent',
              transition: 'color 0.1s',
            }}>
              {label}
            </Link>
          ))}
        </nav>

        {/* Search */}
        <form onSubmit={handleSearch} style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search teams…"
            style={{
              background: '#1e1e1e',
              border: '1px solid #2e2e2e',
              borderRadius: '3px',
              padding: '5px 12px',
              fontSize: '13px',
              color: '#ddd8cc',
              outline: 'none',
              width: '200px',
              transition: 'border-color 0.15s',
            }}
            onFocus={e => { e.currentTarget.style.borderColor = '#4a4a4a' }}
            onBlur={e => { e.currentTarget.style.borderColor = '#2e2e2e' }}
          />
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {username === undefined ? null : username ? (
            <div ref={menuRef} style={{ position: 'relative' }}>
              <button
                onClick={() => setMenuOpen(o => !o)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#c8946a',
                  padding: '4px 8px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  borderRadius: '4px',
                }}
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={username}
                    style={{ width: '24px', height: '24px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                  />
                ) : (
                  <div style={{
                    width: '24px', height: '24px', borderRadius: '50%',
                    background: '#3a3a3a', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: '11px', color: '#8a8278', flexShrink: 0,
                  }}>
                    {username[0].toUpperCase()}
                  </div>
                )}
                {username}
                <svg width="10" height="6" viewBox="0 0 10 6" fill="none" style={{ marginLeft: '2px', opacity: 0.6 }}>
                  <path d="M1 1l4 4 4-4" stroke="#8a8278" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>

              {menuOpen && (
                <div style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  right: 0,
                  background: '#1e1e1e',
                  border: '1px solid #3a3a3a',
                  borderRadius: '6px',
                  minWidth: '160px',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                  overflow: 'hidden',
                  zIndex: 100,
                }}>
                  <Link
                    href={`/members/${username}`}
                    onClick={() => setMenuOpen(false)}
                    style={{
                      display: 'block',
                      padding: '10px 16px',
                      fontSize: '13px',
                      color: '#ddd8cc',
                      textDecoration: 'none',
                      borderBottom: '1px solid #2a2a2a',
                    }}
                  >
                    View profile
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => setMenuOpen(false)}
                    style={{
                      display: 'block',
                      padding: '10px 16px',
                      fontSize: '13px',
                      color: '#ddd8cc',
                      textDecoration: 'none',
                      borderBottom: '1px solid #2a2a2a',
                    }}
                  >
                    Settings
                  </Link>
                  <button
                    onClick={handleSignOut}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 16px',
                      fontSize: '13px',
                      color: '#d06858',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link href="/login" style={{
                fontSize: '13px',
                color: '#6a6260',
                padding: '5px 10px',
              }}>
                Sign in
              </Link>
              <Link href="/signup" style={{
                fontSize: '13px',
                fontWeight: 600,
                background: '#c8782a',
                color: '#fff',
                padding: '5px 14px',
                borderRadius: '3px',
              }}>
                Create account
              </Link>
            </>
          )}
        </div>

      </div>
    </header>
  )
}
