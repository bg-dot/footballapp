'use client'
import Link from './LocaleLink'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import NotificationsBell from './NotificationsBell'
import SearchBox from './SearchBox'
import LocaleSwitcher from './LocaleSwitcher'
import { useLocale, useMessages } from '@/lib/i18n/client'
import { localeHref, splitLocale } from '@/lib/i18n/config'

export default function Navbar() {
  const path = usePathname()
  const router = useRouter()
  const locale = useLocale()
  const { nav } = useMessages()
  const [username, setUsername] = useState<string | null | undefined>(undefined)
  const [userId, setUserId] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [supabase] = useState(createSupabaseBrowserClient)

  // Active-state checks compare against the locale-stripped path so
  // /tr/matches highlights the Matches link too
  const { path: purePath } = splitLocale(path)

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
    router.push(localeHref(locale, '/'))
    router.refresh()
  }

  // Keep the core retention loop visible. The daily game is the strongest
  // return-reason a small community has (no content dependency, same
  // question for everyone, streak-driven) so it belongs in primary nav, not
  // buried under Explore. Reference and seasonal destinations stay available
  // under Explore instead of competing with every primary task.
  const primaryLinks = [
    { href: '/matches', label: nav.matches },
    { href: '/feed', label: nav.feed },
    { href: '/game', label: nav.game },
    { href: '/members', label: nav.members },
    { href: '/lists', label: nav.lists },
  ]
  const exploreLinks = [
    { href: '/players', label: nav.players },
    { href: '/leagues', label: nav.leagues },
    { href: '/world-cup', label: nav.wc26 },
  ]
  const mobileLinks = [...primaryLinks, ...exploreLinks]
  const isActive = (href: string) => purePath === href || purePath.startsWith(`${href}/`)
  const exploreActive = exploreLinks.some(({ href }) => isActive(href))

  return (
    <>
      <header style={{
        background: scrolled || mobileOpen ? 'var(--bg)' : 'transparent',
        borderBottom: scrolled || mobileOpen ? '1px solid #2e2e2e' : '1px solid transparent',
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
          <Link href="/" aria-label="90X home" style={{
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
          <nav className="nav-desktop" aria-label={nav.mainLabel} style={{ gap: '4px', alignItems: 'center' }}>
            {primaryLinks.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={isActive(href) ? 'page' : undefined} style={{
                fontSize: '12px',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: href === '/world-cup' ? '#c8a040' : isActive(href) ? '#ffffff' : '#cbc4ba',
                whiteSpace: 'nowrap',
                padding: '4px 10px',
                borderRadius: '3px',
                background: isActive(href) ? 'var(--bg3)' : 'transparent',
                textShadow: scrolled ? 'none' : '0 1px 3px rgba(0,0,0,0.7)',
                transition: 'color 0.1s',
              }}>
                {label}
              </Link>
            ))}
            <details className="nav-more">
              <summary aria-current={exploreActive ? 'page' : undefined}>{nav.more}</summary>
              <div className="nav-more-menu" role="group" aria-label={nav.exploreLabel}>
                {exploreLinks.map(({ href, label }) => (
                  <Link key={href} href={href} aria-current={isActive(href) ? 'page' : undefined}>
                    {label}
                  </Link>
                ))}
              </div>
            </details>
          </nav>

          {/* Desktop search */}
          <div className="nav-desktop" style={{ flex: 1, justifyContent: 'center' }}>
            <SearchBox />
          </div>

          {/* Spacer on mobile */}
          <div style={{ flex: 1 }} />

          {/* Desktop user section */}
          <div className="nav-desktop" style={{ alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <LocaleSwitcher />
            {username && userId && <NotificationsBell userId={userId} />}
            {username && <Link href="/messages" aria-label={nav.messages} title={nav.messages} style={{ display: 'flex', color: isActive('/messages') ? '#fff' : '#9aabb7', padding: '5px' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/>
              </svg>
            </Link>}
            {username === undefined ? null : username ? (
              <div ref={menuRef} style={{ position: 'relative' }}>
                <button
                  onClick={() => setMenuOpen(o => !o)}
                  aria-expanded={menuOpen}
                  aria-controls="profile-menu"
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
                  <div id="profile-menu" style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    background: 'var(--surface)',
                    border: '1px solid #3a3a3a',
                    borderRadius: '6px',
                    minWidth: '160px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                    overflow: 'hidden',
                    zIndex: 100,
                  }}>
                    <DropdownLinks
                      username={username}
                      labels={{ viewProfile: nav.viewProfile, messages: nav.messages, myTickets: nav.myTickets, settings: nav.settings, signOut: nav.signOut }}
                      onClose={() => setMenuOpen(false)}
                      onSignOut={handleSignOut}
                    />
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
                  {nav.signIn}
                </Link>
                <Link href="/signup" style={{
                  fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
                  background: '#c8782a', color: '#fff',
                  padding: '6px 14px', borderRadius: '3px',
                }}>
                  {nav.createAccount}
                </Link>
              </>
            )}
          </div>

          {/* Mobile right: avatar + hamburger */}
          <div className="nav-mobile-btn" style={{ alignItems: 'center', gap: '10px', flexShrink: 0 }}>
            {username && userId && <NotificationsBell userId={userId} />}
            {username && <Link href="/messages" aria-label={nav.messages} title={nav.messages} style={{ display: 'flex', color: isActive('/messages') ? '#fff' : '#9aabb7', padding: '5px' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/>
              </svg>
            </Link>}
            {username ? (
              <Link href={`/members/${username}`}>
                <Avatar url={avatarUrl} name={username} size={28} />
              </Link>
            ) : username === null ? (
              <Link href="/login" style={{ fontSize: '13px', color: '#c8782a', fontWeight: 600 }}>
                {nav.signIn}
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
              aria-label={nav.menu}
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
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
        <div id="mobile-navigation" className="nav-mobile-menu" role="navigation" aria-label={nav.mainLabel} style={{
          position: 'fixed',
          top: '52px',
          left: 0,
          right: 0,
          background: 'var(--bg)',
          borderBottom: '1px solid #2e2e2e',
          zIndex: 49,
          padding: '12px 0 16px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}>
          <div className="container">
            {/* Search */}
            <div style={{ marginBottom: '12px' }}>
              <SearchBox mobile onNavigate={() => setMobileOpen(false)} />
            </div>

            {/* Nav links */}
            {mobileLinks.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={isActive(href) ? 'page' : undefined} style={{
                display: 'block',
                padding: '10px 4px',
                fontSize: '15px',
                color: isActive(href) ? '#e8e0d8' : '#8a8278',
                borderBottom: '1px solid #1e1e1e',
                fontWeight: isActive(href) ? 600 : 400,
              }}>
                {label}
              </Link>
            ))}

            {/* Language */}
            <div style={{ padding: '10px 4px', borderBottom: '1px solid #1e1e1e' }}>
              <LocaleSwitcher />
            </div>

            {/* Auth links */}
            {username ? (
              <div style={{ marginTop: '8px' }}>
                <Link href={`/members/${username}`} style={{ display: 'block', padding: '10px 4px', fontSize: '15px', color: '#c8946a', borderBottom: '1px solid #1e1e1e' }}>
                  {nav.viewProfile}
                </Link>
                <Link href="/messages" style={{ display: 'block', padding: '10px 4px', fontSize: '15px', color: '#9aabb7', borderBottom: '1px solid #25313c' }}>
                  {nav.messages}
                </Link>
                <Link href="/tickets" style={{ display: 'block', padding: '10px 4px', fontSize: '15px', color: '#8a8278', borderBottom: '1px solid #1e1e1e' }}>
                  {nav.myTickets}
                </Link>
                <Link href="/settings" style={{ display: 'block', padding: '10px 4px', fontSize: '15px', color: '#8a8278', borderBottom: '1px solid #1e1e1e' }}>
                  {nav.settings}
                </Link>
                <button onClick={handleSignOut} style={{
                  display: 'block', width: '100%', textAlign: 'left',
                  padding: '10px 4px', fontSize: '15px', color: '#d06858',
                  background: 'none', border: 'none', cursor: 'pointer', marginTop: '4px',
                }}>
                  {nav.signOut}
                </button>
              </div>
            ) : username === null ? (
              <div style={{ marginTop: '8px', display: 'flex', gap: '10px' }}>
                <Link href="/login" style={{ flex: 1, textAlign: 'center', padding: '10px', fontSize: '14px', color: '#8a8278', border: '1px solid #2e2e2e', borderRadius: '4px' }}>
                  {nav.signIn}
                </Link>
                <Link href="/signup" style={{ flex: 1, textAlign: 'center', padding: '10px', fontSize: '14px', fontWeight: 600, background: '#c8782a', color: '#fff', borderRadius: '4px' }}>
                  {nav.createAccount}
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
      background: 'var(--border2)', display: 'flex', alignItems: 'center',
      justifyContent: 'center', fontSize: size * 0.45, color: '#8a8278', flexShrink: 0,
    }}>
      {name[0].toUpperCase()}
    </div>
  )
}

function DropdownLinks({
  username,
  labels,
  onClose,
  onSignOut,
}: {
  username: string
  labels: { viewProfile: string; messages: string; myTickets: string; settings: string; signOut: string }
  onClose: () => void
  onSignOut: () => void
}) {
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
      <Link href={`/members/${username}`} onClick={onClose} style={itemStyle}>{labels.viewProfile}</Link>
      <Link href="/messages" onClick={onClose} style={itemStyle}>{labels.messages}</Link>
      <Link href="/tickets" onClick={onClose} style={itemStyle}>{labels.myTickets}</Link>
      <Link href="/settings" onClick={onClose} style={itemStyle}>{labels.settings}</Link>
      <button onClick={onSignOut} style={{
        display: 'block', width: '100%', textAlign: 'left',
        padding: '10px 16px', fontSize: '13px', color: '#d06858',
        background: 'none', border: 'none', cursor: 'pointer',
      }}>
        {labels.signOut}
      </button>
    </>
  )
}
