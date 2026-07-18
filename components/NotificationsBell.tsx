'use client'
import { useEffect, useRef, useState } from 'react'
import { timeAgo } from '@/lib/format'
import Link from '@/components/LocaleLink'
import { useLocale } from '@/lib/i18n/client'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import { track } from '@/lib/analytics'

type Notification = {
  id: string
  type: 'follow' | 'reply' | 'comment_like' | 'post_like' | 'post_reply'
  match_id: string | null
  post_id: string | null
  read: boolean
  created_at: string
  actor: { username: string; avatar_url: string | null } | null
}


function label(n: Notification, locale: 'en' | 'tr'): string {
  const tr = locale === 'tr'
  switch (n.type) {
    case 'follow': return tr ? 'seni takip etmeye başladı' : 'started following you'
    case 'reply': return tr ? 'yorumuna yanıt verdi' : 'replied to your comment'
    case 'comment_like': return tr ? 'yorumunu beğendi' : 'liked your comment'
    case 'post_like': return tr ? 'gönderini beğendi' : 'liked your post'
    case 'post_reply': return tr ? 'gönderine yanıt verdi' : 'replied to your post'
  }
}

export default function NotificationsBell({ userId }: { userId: string }) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const locale = useLocale()
  const [items, setItems] = useState<Notification[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  async function load() {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, match_id, post_id, read, created_at, actor:users!notifications_actor_id_fkey(username, avatar_url)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(15)
    if (error) return // table missing until the migration runs
    const rows = (data as unknown as Notification[]) ?? []
    setItems(rows)
    setUnread(rows.filter(n => !n.read).length)
  }

  useEffect(() => {
    // defer the first load so the effect itself stays side-effect free
    const initial = setTimeout(load, 0)
    const interval = setInterval(load, 60_000)
    return () => {
      clearTimeout(initial)
      clearInterval(interval)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  async function toggleOpen() {
    const next = !open
    setOpen(next)
    if (next && unread > 0) {
      setUnread(0)
      setItems(prev => prev.map(n => ({ ...n, read: true })))
      await supabase
        .from('notifications')
        .update({ read: true })
        .eq('user_id', userId)
        .eq('read', false)
    }
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={toggleOpen}
        aria-label={locale === 'tr' ? 'Bildirimler' : 'Notifications'}
        style={{
          position: 'relative',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '6px',
          color: open ? '#ddd8cc' : '#8a8278',
          display: 'flex',
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && (
          <span style={{
            position: 'absolute',
            top: '0',
            right: '0',
            minWidth: '15px',
            height: '15px',
            borderRadius: '8px',
            background: '#c8782a',
            color: '#1a1a1a',
            fontSize: '10px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 3px',
          }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div style={{
          position: 'absolute',
          top: 'calc(100% + 8px)',
          right: 0,
          width: '300px',
          background: '#1e1e1e',
          border: '1px solid #3a3a3a',
          borderRadius: '6px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          zIndex: 100,
          maxHeight: '380px',
          overflowY: 'auto',
        }}>
          <div style={{ padding: '10px 14px', fontSize: '11px', fontWeight: 700, color: '#8a8278', textTransform: 'uppercase', letterSpacing: '0.08em', borderBottom: '1px solid #2a2a2a' }}>
            {locale === 'tr' ? 'Bildirimler' : 'Notifications'}
          </div>
          {items.length === 0 ? (
            <div style={{ padding: '20px 14px', fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>
              {locale === 'tr' ? 'Henüz bildirim yok. Biri seni takip ettiğinde, gönderini beğendiğinde veya yanıtladığında burada görünür.' : 'Nothing yet. Follows, likes and replies will appear here.'}
            </div>
          ) : (
            <>
            {items.map(n => {
              const href = n.type === 'follow'
                ? `/members/${n.actor?.username ?? ''}`
                : n.type === 'post_like' || n.type === 'post_reply'
                  ? (n.post_id ? `/posts/${n.post_id}` : '/feed')
                  : n.match_id ? `/match/${n.match_id}` : '#'
              return (
                <Link
                  key={n.id}
                  href={href}
                  onClick={() => {
                    setOpen(false)
                    track('notification_opened', { type: n.type })
                    if (n.type === 'reply' || n.type === 'post_reply') track('reply_received')
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 14px',
                    borderBottom: '1px solid #262626',
                    textDecoration: 'none',
                    background: n.read ? 'transparent' : 'rgba(200,120,42,0.06)',
                  }}
                >
                  {n.actor?.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={n.actor.avatar_url} alt="" style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                  ) : (
                    <span style={{
                      width: 28, height: 28, borderRadius: '50%', background: '#2a2a2a', flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '12px', color: '#8a8278', fontWeight: 700,
                    }}>
                      {n.actor?.username?.[0]?.toUpperCase() ?? '?'}
                    </span>
                  )}
                  <span style={{ flex: 1, fontSize: '13px', color: '#b8b4aa', lineHeight: 1.4 }}>
                    <span style={{ color: '#c8946a', fontWeight: 600 }}>{n.actor?.username ?? (locale === 'tr' ? 'Birisi' : 'Someone')}</span>
                    {' '}{label(n, locale)}
                  </span>
                  <span style={{ fontSize: '11px', color: '#525050', flexShrink: 0 }}>{timeAgo(n.created_at)}</span>
                </Link>
              )
            })}
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              style={{
                display: 'block', textAlign: 'center', padding: '10px 14px',
                fontSize: '12px', fontWeight: 600, color: '#c8782a',
              }}
            >
              {locale === 'tr' ? 'Tüm bildirimleri gör →' : 'View all notifications →'}
            </Link>
            </>
          )}
        </div>
      )}
    </div>
  )
}
