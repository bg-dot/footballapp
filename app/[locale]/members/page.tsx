import type { Metadata } from 'next'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import Link from '@/components/LocaleLink'
import { accentFor } from '@/lib/palette'


export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  return {
    title: locale === 'tr' ? 'Üyeler' : 'Members',
    alternates: localizedAlternates('/members', locale),
    
  }
}

async function getMembers(page: number) {
  const supabase = createSupabaseAdminClient()
  const perPage = 40
  const offset = (page - 1) * perPage

  const { data: members, count } = await supabase
    .from('users')
    .select('id, username, avatar_url, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + perPage - 1)

  if (!members) return { members: [], total: 0 }

  // Log counts come pre-aggregated from the user_log_counts view
  // (scripts/migrate-hardening.sql) instead of fetching every log row
  const userIds = members.map(m => m.id)
  const { data: logCounts, error } = await supabase
    .from('user_log_counts')
    .select('user_id, log_count')
    .in('user_id', userIds)

  const countMap: Record<string, number> = {}
  if (!error) {
    for (const row of logCounts ?? []) {
      countMap[row.user_id] = row.log_count
    }
  } else {
    // Fallback for databases where the migration hasn't been run yet
    const { data: rows } = await supabase
      .from('user_match_logs')
      .select('user_id')
      .in('user_id', userIds)
    for (const row of rows ?? []) {
      countMap[row.user_id] = (countMap[row.user_id] ?? 0) + 1
    }
  }

  return {
    members: members.map(m => ({ ...m, log_count: countMap[m.id] ?? 0 })),
    total: count ?? 0,
  }
}

function formatJoined(dateStr: string, locale: 'en' | 'tr') {
  return new Date(dateStr).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', { month: 'short', year: 'numeric' })
}

export default async function MembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ page?: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const { page: pageParam } = await searchParams
  const page = Math.max(1, parseInt(pageParam ?? '1'))
  const { members, total } = await getMembers(page)
  const totalPages = Math.ceil(total / 40)

  return (
    <div className="container" style={{ padding: '48px 20px' }}>
      <div style={{ marginBottom: '36px' }}>
        <h1 style={{
          fontFamily: 'Georgia, serif',
          fontSize: '28px',
          fontWeight: 700,
          color: '#eee8dc',
          marginBottom: '8px',
        }}>
          {dict.pages.members.title}
        </h1>
        <p style={{ fontSize: '14px', color: '#8a8278' }}>
          {total.toLocaleString(locale === 'tr' ? 'tr-TR' : 'en-GB')} {total === 1 ? dict.pages.members.member : dict.pages.members.members}
        </p>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
        gap: '12px',
        marginBottom: '36px',
      }}>
        {members.map(member => (
          <Link
            key={member.id}
            href={`/members/${member.username}`}
            style={{ textDecoration: 'none' }}
          >
            <div style={{
              background: '#1e1e1e',
              border: '1px solid #2e2e2e',
              borderLeft: `3px solid ${accentFor(member.username)}`,
              borderRadius: '6px',
              padding: '16px',
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              transition: 'border-color 0.15s',
            }}>
              {/* Avatar — fallback tinted with the member's accent color */}
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                background: member.avatar_url ? '#2e2e2e' : `${accentFor(member.username)}33`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '16px',
                fontWeight: 700,
                color: member.avatar_url ? '#525050' : accentFor(member.username),
                flexShrink: 0,
                overflow: 'hidden',
              }}>
                {member.avatar_url
                  ? <img src={member.avatar_url} alt={member.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : member.username[0].toUpperCase()
                }
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#c8946a',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}>
                  {member.username}
                </div>
                <div style={{ fontSize: '11px', color: '#525050', marginTop: '2px' }}>
                  {member.log_count} {dict.pages.members.logged} · {formatJoined(member.created_at, locale)}
                </div>
              </div>
            </div>
          </Link>
        ))}

        {members.length === 0 && (
          <div style={{ color: '#525050', fontSize: '14px', fontStyle: 'italic', gridColumn: '1 / -1' }}>
            {dict.pages.members.none}
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
          {page > 1 && (
            <Link href={`/members?page=${page - 1}`} style={{
              padding: '6px 14px', fontSize: '13px', color: '#8a8278',
              border: '1px solid #2e2e2e', borderRadius: '4px',
            }}>
              ← {dict.pages.members.previous}
            </Link>
          )}
          <span style={{ padding: '6px 14px', fontSize: '13px', color: '#525050' }}>
            {page} / {totalPages}
          </span>
          {page < totalPages && (
            <Link href={`/members?page=${page + 1}`} style={{
              padding: '6px 14px', fontSize: '13px', color: '#8a8278',
              border: '1px solid #2e2e2e', borderRadius: '4px',
            }}>
              {dict.pages.members.next} →
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
