import { ImageResponse } from 'next/og'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'

export const alt = 'List on 90X'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Dynamic OG card for shared lists (docs/product-review-roadmap.md P1 1.7).
async function getListForCard(id: string) {
  const supabase = createSupabaseAdminClient()
  const [{ data: list }, { count }] = await Promise.all([
    supabase
      .from('user_lists')
      .select('name, description, user:users(username)')
      .eq('id', id)
      .eq('is_public', true)
      .maybeSingle(),
    supabase
      .from('user_list_matches')
      .select('id', { count: 'exact', head: true })
      .eq('list_id', id),
  ])
  return {
    list: list as unknown as { name: string; description: string | null; user: { username: string } | null } | null,
    // Never disclose the size of a private or missing list through its OG image.
    matchCount: list ? (count ?? 0) : 0,
  }
}

export default async function Image({
  params,
}: {
  params: Promise<{ id: string; locale: string }>
}) {
  const { id, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  let list = null
  let matchCount = 0
  try {
    const result = await getListForCard(id)
    list = result.list
    matchCount = result.matchCount
  } catch { /* fall through to generic card */ }

  const matchWord = locale === 'tr' ? 'maç' : matchCount === 1 ? 'match' : 'matches'
  const byLine = list?.user?.username
    ? (locale === 'tr' ? `@${list.user.username} tarafından` : `by @${list.user.username}`)
    : '90X'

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
        <div style={{ display: 'flex', fontSize: 26, color: '#a09888', textTransform: 'uppercase', letterSpacing: 4 }}>
          {locale === 'tr' ? 'Liste' : 'List'}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', fontSize: 64, fontWeight: 700, lineHeight: 1.15 }}>
            {list?.name ?? '90X'}
          </div>
          {list?.description ? (
            <div style={{ display: 'flex', fontSize: 30, color: '#a09888', maxWidth: 950 }}>
              {list.description.slice(0, 140)}
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          <div style={{ display: 'flex', fontSize: 24, color: '#6a6460' }}>
            {byLine} · {matchCount} {matchWord}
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
