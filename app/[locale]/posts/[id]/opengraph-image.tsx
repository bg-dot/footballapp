import { ImageResponse } from 'next/og'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'

export const alt = 'Post on 90X'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Dynamic OG card for shared posts (docs/product-review-roadmap.md P1 1.7)
// — previously posts had no card of their own and fell back to the generic
// site-wide one, which doesn't say who wrote what.
async function getPostForCard(id: string) {
  const supabase = createSupabaseAdminClient()
  const { data } = await supabase
    .from('posts')
    .select('body, user:users(username, avatar_url)')
    .eq('id', id)
    .single()
  return data as unknown as {
    body: string
    user: { username: string; avatar_url: string | null } | null
  } | null
}

export default async function Image({
  params,
}: {
  params: Promise<{ id: string; locale: string }>
}) {
  const { id, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  let post = null
  try {
    post = await getPostForCard(id)
  } catch { /* fall through to generic card */ }

  const username = post?.user?.username ?? '90X'
  const body = post?.body ?? ''

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #14181c 0%, #1d242b 60%, #14181c 100%)',
          color: '#eee8dc',
          padding: 64,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {post?.user?.avatar_url ? (
            <img
              src={post.user.avatar_url}
              width={72}
              height={72}
              alt=""
              style={{ borderRadius: 36 }}
            />
          ) : (
            <div
              style={{
                width: 72, height: 72, borderRadius: 36, background: '#2a2f36',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 32, color: '#8a8278',
              }}
            >
              {username[0]?.toUpperCase() ?? '?'}
            </div>
          )}
          <div style={{ display: 'flex', fontSize: 36, fontWeight: 700 }}>@{username}</div>
        </div>

        <div
          style={{
            display: 'flex',
            fontSize: body.length > 140 ? 44 : 56,
            fontWeight: 600,
            lineHeight: 1.3,
            maxHeight: 340,
            overflow: 'hidden',
          }}
        >
          {body.slice(0, 220)}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          <div style={{ display: 'flex', fontSize: 24, color: '#6a6460' }}>
            {locale === 'tr' ? "90X'te bir gönderi" : 'A post on 90X'}
          </div>
          <div style={{ display: 'flex', fontSize: 34, fontWeight: 700 }}>
            90<span style={{ color: '#e8112d' }}>X</span>
          </div>
        </div>
      </div>
    ),
    { ...size }
  )
}
