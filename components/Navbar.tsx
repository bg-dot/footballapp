'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import NotificationsBell from './NotificationsBell'

export default function Navbar() {
  const path = usePathname()
  const router = useRouter()
  const [username, setUsername] = useState<string | null | undefined>(undefined)
  const [userId, setUserId] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [supabase] = useState(createSupabaseBrowserClient)

  useEffect(() => {
    function handleScroll() {
      setScrolled(window.scrollY > 24)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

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
      if (session?.user) { setUserId(session.user.id); loadUser(session.user.id) }
      else { setUsername(null); setUserId(null) }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) { setUserId(session.user.id); loadUser(session.user.id) }
      else { setUsername(null); setUserId(null) }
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

  // Close mobile menu on route change
  useEffect(() => { setMobileOpen(false) }, [path])

  async function handleSignOut() {
    setMenuOpen(false)
    setMobileOpen(false)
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
      setMobileOpen(false)
    }
  }

  const links = [
    { href: '/feed', label: 'Activity' },
    { href: '/matches', label: 'Matches' },
    { href: '/game', label: 'Game' },
    { href: '/leagues', label: 'Leagues' },
    { href: '/members', label: 'Members' },
    { href: '/lists', label: 'Lists' },
  ]

  return (
    <>
      <header style={{
        background: scrolled || mobileOpen ? '#141414' : 'rgba(18,18,18,0.38)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        borderBottom: scrolled || mobileOpen ? '1px solid #2e2e2e' : '1px solid rgba(255,255,255,0.06)',
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 50,
        transition: 'background 0.2s ease, border-color 0.2s ease',
      }}>
        <div className="container" style={{
          display: 'flex',
          alignItems: 'center',
          height: '52px',
          gap: '16px',
        }}>

          {/* Logo */}
          <Link href="/" style={{
            fontFamily: 'Georgia, serif',
            fontSize: '17px',
            fontWeight: 700,
            color: '#e8e0d8',
            letterSpacing: '0.01em',
            flexShrink: 0,
            textShadow: scrolled ? 'none' : '0 1px 3px rgba(0,0,0,0.7)',
          }}>
            90<span style={{ color: '#c8782a' }}>X</span>
          </Link>

          {/* Desktop nav links */}
          <nav className="nav-desktop" style={{ gap: '4px' }}>
            {links.map(({ href, label }) => (
              <Link key={href} href={href} style={{
                fontSize: '12px',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: path === href ? '#ffffff' : '#cbc4ba',
                padding: '4px 10px',
                borderRadius: '3px',
                background: path === href ? '#2a2a2a' : 'transparent',
                textShadow: scrolled ? 'none' : '0 1px 3px rgba(0,0,0,0.7)',
                transition: 'color 0.1s',
              }}>
                {label}
              </Link>
            ))}
          </nav>

          {/* Desktop search */}
          <form onSubmit={handleSearch} className="nav-desktop" style={{ flex: 1, justifyContent: 'center' }}>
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

          {/* Spacer on mobile */}
          <div style={{ flex: 1 }} />

          {/* Desktop user section */}
          <div className="nav-desktop" style={{ alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {username && userId && <NotificationsBell userId={userId} />}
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
                  <Avatar url={avatarUrl} name={username} size={24} />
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
                    <DropdownLinks username={username} onClose={() => setMenuOpen(false)} onSignOut={handleSignOut} />
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link href="/login" style={{
                  fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
                  color: '#cbc4ba', padding: '5px 10px',
                  textShadow: scrolled ? 'none' : '0 1px 3px rgba(0,0,0,0.7)',
                }}>
                  Sign in
                </Link>
                <Link href="/signup" style={{
                  fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
                  background: '#c8782a', color: '#fff',
                  padding: '6px 14px', borderRadius: '3px',
                }}>
                  Create account
                </Link>
              </>
            )}
          </div>

          {/* Mobile right: avatar + hamburger */}
          <div className="nav-mobile-btn" style={{ alignItems: 'center', gap: '10px', flexShrink: 0 }}>
            {username && userId && <NotificationsBell userId={userId} />}
            {username ? (
              <Link href={`/members/${username}`}>
                <Avatar url={avatarUrl} name={username} size={28} />
              </Link>
            ) : username === null ? (
              <Link href="/login" style={{ fontSize: '13px', color: '#c8782a', fontWeight: 600 }}>
                Sign in
              </Link>
            ) : null}

            <button
              onClick={() => setMobileOpen(o => !o)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: '6px',
                color: '#8a8278',
                display: 'flex',
                alignItems: 'center',
              }}
              aria-label="Menu"
            >
              {mobileOpen ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
                </svg>
              )}
            </button>
          </div>

        </div>
      </header>

      {/* Mobile dropdown menu */}
      {mobileOpen && (
        <div className="nav-mobile-menu" style={{
          position: 'fixed',
          top: '52px',
          left: 0,
          right: 0,
          background: '#141414',
          borderBottom: '1px solid #2e2e2e',
          zIndex: 49,
          padding: '12px 0 16px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}>
          <div className="container">
            {/* Search */}
            <form onSubmit={handleSearch} style={{ marginBottom: '12px' }}>
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search teams…"
                style={{
                  width: '100%',
                  background: '#1e1e1e',
                  border: '1px solid #2e2e2e',
                  borderRadius: '4px',
                  padding: '8px 12px',
                  fontSize: '14px',
                  color: '#ddd8cc',
                  outline: 'none',
                }}
              />
            </form>

            {/* Nav links */}
            {links.map(({ href, label }) => (
              <Link key={href} href={href} style={{
                display: 'block',
                padding: '10px 4px',
                fontSize: '15px',
                color: path === href ? '#e8e0d8' : '#8a8278',
                borderBottom: '1px solid #1e1e1e',
                fontWeight: path === href ? 600 : 400,
              }}>
                {label}
              </Link>
            ))}

            {/* Auth links */}
            {username ? (
              <div style={{ marginTop: '8px' }}>
                <Link href={`/members/${username}`} style={{ display: 'block', padding: '10px 4px', fontSize: '15px', color: '#c8946a', borderBottom: '1px solid #1e1e1e' }}>
                  View profile
                </Link>
                <Link href="/tickets" style={{ display: 'block', padding: '10px 4px', fontSize: '15px', color: '#8a8278', borderBottom: '1px solid #1e1e1e' }}>
                  My tickets
                </Link>
                <Link href="/settings" style={{ display: 'block', padding: '10px 4px', fontSize: '15px', color: '#8a8278', borderBottom: '1px solid #1e1e1e' }}>
                  Settings
                </Link>
                <button onClick={handleSignOut} style={{
                  display: 'block', width: '100%', textAlign: 'left',
                  padding: '10px 4px', fontSize: '15px', color: '#d06858',
                  background: 'none', border: 'none', cursor: 'pointer', marginTop: '4px',
                }}>
                  Sign out
                </button>
              </div>
            ) : username === null ? (
              <div style={{ marginTop: '8px', display: 'flex', gap: '10px' }}>
                <Link href="/login" style={{ flex: 1, textAlign: 'center', padding: '10px', fontSize: '14px', color: '#8a8278', border: '1px solid #2e2e2e', borderRadius: '4px' }}>
                  Sign in
                </Link>
                <Link href="/signup" style={{ flex: 1, textAlign: 'center', padding: '10px', fontSize: '14px', fontWeight: 600, background: '#c8782a', color: '#fff', borderRadius: '4px' }}>
                  Create account
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </>
  )
}

function Avatar({ url, name, size }: { url: string | null; name: string; size: number }) {
  if (url) {
    return <img src={url} alt={name} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: '#3a3a3a', display: 'flex', alignItems: 'center',
      justifyContent: 'center', fontSize: size * 0.45, color: '#8a8278', flexShrink: 0,
    }}>
      {name[0].toUpperCase()}
    </div>
  )
}

function DropdownLinks({ username, onClose, onSignOut }: { username: string; onClose: () => void; onSignOut: () => void }) {
  const itemStyle: React.CSSProperties = {
    display: 'block',
    padding: '10px 16px',
    fontSize: '13px',
    color: '#ddd8cc',
    textDecoration: 'none',
    borderBottom: '1px solid #2a2a2a',
  }
  return (
    <>
      <Link href={`/members/${username}`} onClick={onClose} style={itemStyle}>View profile</Link>
      <Link href="/tickets" onClick={onClose} style={itemStyle}>My tickets</Link>
      <Link href="/settings" onClick={onClose} style={itemStyle}>Settings</Link>
      <button onClick={onSignOut} style={{
        display: 'block', width: '100%', textAlign: 'left',
        padding: '10px 16px', fontSize: '13px', color: '#d06858',
        background: 'none', border: 'none', cursor: 'pointer',
      }}>
        Sign out
      </button>
    </>
  )
}
