import type { Metadata } from 'next'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import Link from '@/components/LocaleLink'
import { accent } from '@/lib/palette'
import EmptyState from '@/components/EmptyState'


export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  return {
    title: locale === 'tr' ? 'Listeler' : 'Lists',
    alternates: localizedAlternates('/lists', locale),
    
  }
}

async function getPublicLists(page: number) {
  const supabase = createSupabaseAdminClient()
  const perPage = 30
  const offset = (page - 1) * perPage

  const { data: lists, count } = await supabase
    .from('user_lists')
    .select(`
      id, name, description, created_at,
      user:users(username)
    `, { count: 'exact' })
    .eq('is_public', true)
    .order('created_at', { ascending: false })
    .range(offset, offset + perPage - 1)

  if (!lists) return { lists: [], total: 0 }

  // Match counts come pre-aggregated from the list_match_counts view
  // (scripts/migrate-hardening.sql) instead of fetching every entry row
  const listIds = lists.map(l => l.id)
  const { data: matchCounts, error } = await supabase
    .from('list_match_counts')
    .select('list_id, match_count')
    .in('list_id', listIds)

  const countMap: Record<string, number> = {}
  if (!error) {
    for (const row of matchCounts ?? []) {
      countMap[row.list_id] = row.match_count
    }
  } else {
    // Fallback for databases where the migration hasn't been run yet
    const { data: rows } = await supabase
      .from('user_list_matches')
      .select('list_id')
      .in('list_id', listIds)
    for (const row of rows ?? []) {
      countMap[row.list_id] = (countMap[row.list_id] ?? 0) + 1
    }
  }

  return {
    lists: lists.map(l => ({ ...l, match_count: countMap[l.id] ?? 0 })),
    total: count ?? 0,
  }
}

function formatDate(dateStr: string, locale: 'en' | 'tr') {
  return new Date(dateStr).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export default async function ListsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ page?: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const t = dict.pages.lists
  const { page: pageParam } = await searchParams
  const page = Math.max(1, parseInt(pageParam ?? '1'))
  const { lists, total } = await getPublicLists(page)
  const totalPages = Math.ceil(total / 30)

  return (
    <div className="container" style={{ padding: '48px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '36px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{
            fontFamily: 'Georgia, serif',
            fontSize: '28px',
            fontWeight: 700,
            color: '#eee8dc',
            marginBottom: '8px',
          }}>
            {dict.pages.lists.title}
          </h1>
          <p style={{ fontSize: '14px', color: '#8a8278' }}>
            {dict.pages.lists.sub}
          </p>
        </div>
        <Link href="/lists/create" style={{
          background: '#c8782a',
          color: '#fff',
          padding: '9px 20px',
          borderRadius: '4px',
          fontSize: '13px',
          fontWeight: 600,
          textDecoration: 'none',
        }}>
          + {t.newList}
        </Link>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
        gap: '14px',
        marginBottom: '36px',
      }}>
        {lists.map((list: any, i: number) => (
          <article key={list.id} style={{
              background: '#1e1e1e',
              border: '1px solid #2e2e2e',
              borderTop: `3px solid ${accent(i)}`,
              borderRadius: '6px',
              padding: '18px 20px',
              height: '100%',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}>
              <Link href={`/lists/${list.id}`} style={{
                fontFamily: 'Georgia, serif',
                fontSize: '15px',
                fontWeight: 700,
                color: '#eee8dc',
              }}>
                {list.name}
              </Link>
              {list.description && (
                <div style={{
                  fontSize: '13px',
                  color: '#8a8278',
                  lineHeight: 1.5,
                  overflow: 'hidden',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical' as const,
                }}>
                  {list.description}
                </div>
              )}
              <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Link href={`/members/${list.user?.username}`} onClick={e => e.stopPropagation()} style={{
                  fontSize: '12px',
                  color: '#c8946a',
                  textDecoration: 'none',
                }}>
                  {list.user?.username}
                </Link>
                <span style={{ fontSize: '12px', color: '#525050' }}>
                  {list.match_count} {list.match_count === 1 ? t.match : t.matches} · {formatDate(list.created_at, locale)}
                </span>
              </div>
          </article>
        ))}

        {lists.length === 0 && (
          <EmptyState
            title={t.emptyTitle}
            body={t.emptyBody}
            actionHref="/lists/create"
            actionLabel={t.createFirst}
          />
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
          {page > 1 && (
            <Link href={`/lists?page=${page - 1}`} style={{
              padding: '6px 14px', fontSize: '13px', color: '#8a8278',
              border: '1px solid #2e2e2e', borderRadius: '4px',
            }}>
              ← {t.previous}
            </Link>
          )}
          <span style={{ padding: '6px 14px', fontSize: '13px', color: '#525050' }}>
            {t.pageOf.replace('{page}', String(page)).replace('{total}', String(totalPages))}
          </span>
          {page < totalPages && (
            <Link href={`/lists?page=${page + 1}`} style={{
              padding: '6px 14px', fontSize: '13px', color: '#8a8278',
              border: '1px solid #2e2e2e', borderRadius: '4px',
            }}>
              {t.next} →
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
