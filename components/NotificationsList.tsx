'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { timeAgo } from '@/lib/format'
import Link from '@/components/LocaleLink'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import { track } from '@/lib/analytics'

const PAGE_SIZE = 20

type Notification = {
  id: string
  type: 'follow' | 'reply' | 'comment_like' | 'post_like' | 'post_reply'
  match_id: string | null
  post_id: string | null
  read: boolean
  created_at: string
  actor: { username: string; avatar_url: string | null } | null
}

export type NotificationsListMessages = {
  empty: string
  today: string
  thisWeek: string
  older: string
  loadingMore: string
  endOfList: string
  someone: string
  follow: string
  reply: string
  commentLike: string
  postLike: string
  postReply: string
}

function label(n: Notification, t: NotificationsListMessages): string {
  switch (n.type) {
    case 'follow': return t.follow
    case 'reply': return t.reply
    case 'comment_like': return t.commentLike
    case 'post_like': return t.postLike
    case 'post_reply': return t.postReply
  }
}

function hrefFor(n: Notification): string {
  if (n.type === 'follow') return `/members/${n.actor?.username ?? ''}`
  if (n.type === 'post_like' || n.type === 'post_reply') return n.post_id ? `/posts/${n.post_id}` : '/feed'
  return n.match_id ? `/match/${n.match_id}` : '#'
}

function groupKey(createdAt: string): 'today' | 'thisWeek' | 'older' {
  const created = new Date(createdAt)
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (created >= startOfToday) return 'today'
  const weekAgo = new Date(startOfToday)
  weekAgo.setDate(weekAgo.getDate() - 7)
  if (created >= weekAgo) return 'thisWeek'
  return 'older'
}

// Individual row: marks itself read once it's actually been on screen for a
// beat, not the instant the panel opens (docs/product-review-roadmap.md P1
// 1.3) — a notification scrolled past in half a second was seen, but not
// really "read".
function NotificationRow({
  notification,
  label: labelText,
  someoneLabel,
  onRead,
}: {
  notification: Notification
  label: string
  someoneLabel: string
  onRead: (id: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (notification.read) return
    const el = ref.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        timer = setTimeout(() => onRead(notification.id), 800)
      } else if (timer) {
        clearTimeout(timer)
        timer = null
      }
    }, { threshold: 0.6 })
    observer.observe(el)
    return () => {
      if (timer) clearTimeout(timer)
      observer.disconnect()
    }
  }, [notification.id, notification.read, onRead])

  return (
    <div ref={ref}>
      <Link
        href={hrefFor(notification)}
        onClick={() => {
          track('notification_opened', { type: notification.type })
          if (notification.type === 'reply' || notification.type === 'post_reply') track('reply_received')
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '12px 16px',
          borderBottom: '1px solid #262626',
          textDecoration: 'none',
          background: notification.read ? 'transparent' : 'rgba(200,120,42,0.06)',
        }}
      >
        {notification.actor?.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={notification.actor.avatar_url} alt="" style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
        ) : (
          <span style={{
            width: 34, height: 34, borderRadius: '50%', background: '#2a2a2a', flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '14px', color: '#8a8278', fontWeight: 700,
          }}>
            {notification.actor?.username?.[0]?.toUpperCase() ?? '?'}
          </span>
        )}
        <span style={{ flex: 1, fontSize: '14px', color: '#b8b4aa', lineHeight: 1.4 }}>
          <span style={{ color: '#c8946a', fontWeight: 600 }}>{notification.actor?.username ?? someoneLabel}</span>
          {' '}{labelText}
        </span>
        <span style={{ fontSize: '11px', color: '#525050', flexShrink: 0 }}>{timeAgo(notification.created_at)}</span>
      </Link>
    </div>
  )
}

export default function NotificationsList({
  userId,
  t,
}: {
  userId: string
  t: NotificationsListMessages
}) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [items, setItems] = useState<Notification[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [initialized, setInitialized] = useState(false)
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const requestInFlight = useRef(false)

  const loadMore = useCallback(async () => {
    if (requestInFlight.current || !hasMore) return
    requestInFlight.current = true
    setLoading(true)
    let query = supabase
      .from('notifications')
      .select('id, type, match_id, post_id, read, created_at, actor:users!notifications_actor_id_fkey(username, avatar_url)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE)
    if (cursor) query = query.lt('created_at', cursor)
    const { data, error } = await query
    if (!error) {
      const rows = (data as unknown as Notification[]) ?? []
      setItems(prev => [...prev, ...rows])
      setCursor(rows.length === PAGE_SIZE ? rows[rows.length - 1].created_at : null)
      setHasMore(rows.length === PAGE_SIZE)
    }
    setLoading(false)
    setInitialized(true)
    requestInFlight.current = false
  }, [supabase, userId, cursor, hasMore])

  useEffect(() => {
    loadMore()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) loadMore()
    }, { rootMargin: '400px 0px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore])

  const markRead = useCallback((id: string) => {
    setItems(prev => prev.map(n => n.id === id ? { ...n, read: true } : n))
    supabase.from('notifications').update({ read: true }).eq('id', id).then()
  }, [supabase])

  if (initialized && items.length === 0) {
    return (
      <div style={{ padding: '32px 16px', fontSize: '14px', color: '#525050', fontStyle: 'italic', textAlign: 'center' }}>
        {t.empty}
      </div>
    )
  }

  const groups: { key: 'today' | 'thisWeek' | 'older'; label: string; items: Notification[] }[] = [
    { key: 'today', label: t.today, items: [] },
    { key: 'thisWeek', label: t.thisWeek, items: [] },
    { key: 'older', label: t.older, items: [] },
  ]
  for (const item of items) {
    groups.find(g => g.key === groupKey(item.created_at))!.items.push(item)
  }

  return (
    <div>
      {groups.filter(g => g.items.length > 0).map(group => (
        <div key={group.key}>
          <div style={{
            padding: '10px 16px', fontSize: '11px', fontWeight: 700, color: '#8a8278',
            textTransform: 'uppercase', letterSpacing: '0.08em', background: '#181818',
          }}>
            {group.label}
          </div>
          {group.items.map(n => (
            <NotificationRow key={n.id} notification={n} label={label(n, t)} someoneLabel={t.someone} onRead={markRead} />
          ))}
        </div>
      ))}

      <div ref={sentinelRef} style={{ height: '1px' }} />
      {loading && (
        <div style={{ padding: '16px', textAlign: 'center', fontSize: '13px', color: '#525050' }}>{t.loadingMore}</div>
      )}
      {!hasMore && items.length > 0 && (
        <div style={{ padding: '16px', textAlign: 'center', fontSize: '13px', color: '#525050' }}>{t.endOfList}</div>
      )}
    </div>
  )
}
