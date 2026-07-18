'use client'

import { useEffect, useState } from 'react'
import Link from './LocaleLink'
import { createSupabaseBrowserClient } from '@/lib/supabase-browser'
import type { FeedItem, FeedPageResult } from '@/lib/feed-types'

export type FollowingPreviewMessages = {
  title: string
  viewFeed: string
}

const PREVIEW_COUNT = 3

// Signed-in homepage teaser of the following feed — client-side self-fetch
// (via the existing /api/feed route) so the homepage stays ISR-cacheable
// for everyone else (docs/product-review-roadmap.md P1 1.1).
export default function FollowingPreview({ t }: { t: FollowingPreviewMessages }) {
  const [supabase] = useState(createSupabaseBrowserClient)
  const [items, setItems] = useState<FeedItem[] | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const res = await fetch('/api/feed?tab=following', { cache: 'no-store' })
      if (!res.ok) return
      const page = (await res.json()) as FeedPageResult
      setItems(page.items.slice(0, PREVIEW_COUNT))
    }
    load()
  }, [supabase])

  if (!items || items.length === 0) return null

  return (
    <section style={{ background: '#1a1a1a', padding: '28px 0' }}>
      <div className="container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h2 style={{ fontFamily: 'Georgia, serif', fontSize: '18px', fontWeight: 700, color: '#eee8dc', margin: 0 }}>
            {t.title}
          </h2>
          <Link href="/feed" style={{ fontSize: '13px', color: '#c8782a' }}>{t.viewFeed}</Link>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {items.map(item => (
            <Link
              key={item.key}
              href={item.postId ? `/posts/${item.postId}` : item.match ? `/match/${item.match.id}` : '/feed'}
              style={{
                display: 'block',
                background: '#1e1e1e',
                border: '1px solid #2e2e2e',
                borderRadius: '6px',
                padding: '12px 16px',
                textDecoration: 'none',
              }}
            >
              <div style={{ fontSize: '13px', color: '#c8946a', fontWeight: 600, marginBottom: '4px' }}>
                {item.user.username}
              </div>
              {item.body && (
                <div style={{
                  fontSize: '13px', color: '#b8b4aa', overflow: 'hidden',
                  textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {item.body}
                </div>
              )}
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
