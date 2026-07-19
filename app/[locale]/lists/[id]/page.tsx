import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { cache } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { localizedAlternates } from '@/lib/i18n/metadata'
import ListMatchManager from '@/components/ListMatchManager'
import RemoveFromListButton from '@/components/RemoveFromListButton'
import LikeListButton from '@/components/LikeListButton'
import ShareButton from '@/components/ShareButton'

// cache() shares the result between generateMetadata and the page render
const getList = cache(async (id: string, publicOnly = false) => {
  const supabase = createSupabaseAdminClient()

  let listQuery = supabase
    .from('user_lists')
    .select(`
      id, name, description, is_public, created_at, user_id,
      user:users(username)
    `)
    .eq('id', id)

  if (publicOnly) listQuery = listQuery.eq('is_public', true)

  const { data: list } = await listQuery.maybeSingle()

  if (!list) return null

  const { data: entries } = await supabase
    .from('user_list_matches')
    .select(`
      id, added_at, note,
      match:matches(
        id, home_score, away_score, status, kickoff_at, round,
        home_team:teams!matches_home_team_id_fkey(name),
        away_team:teams!matches_away_team_id_fkey(name),
        season:seasons(year, competition:competitions(name, slug))
      )
    `)
    .eq('list_id', id)
    .order('added_at', { ascending: false })

  return { list: list as any, entries: (entries ?? []) as any[] }
})

export async function generateMetadata(
  { params }: { params: Promise<{ id: string; locale: string }> }
): Promise<Metadata> {
  const { id, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  // Metadata is public output. Private list names and counts must never be embedded.
  const result = await getList(id, true)
  if (!result) return {}

  const { list, entries } = result
  const title = list.name
  const description =
    (list.description ? `${list.description} — ` : '') +
    `A list of ${entries.length} ${entries.length === 1 ? 'match' : 'matches'} by @${
      list.user?.username ?? 'a 90X member'
    } on 90X.`

  return {
    title,
    description,
    alternates: localizedAlternates(`/lists/${id}`, locale),
    // Private lists stay out of search results
    robots: list.is_public ? undefined : { index: false, follow: false },
    openGraph: { title, description, type: 'website', url: `/lists/${id}` },
    twitter: { card: 'summary', title, description },
  }
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default async function ListDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const result = await getList(id, false)
  if (!result) notFound()

  const { list, entries } = result

  // Check if viewer is the owner
  let isOwner = false
  let viewerUserId: string | null = null
  try {
    const supabase = await createSupabaseServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      viewerUserId = user.id
      isOwner = user.id === list.user_id
    }
  } catch { /* not logged in */ }

  // The admin client is needed for the embedded profile and counts, but must not
  // turn a guessed UUID into access to a private list.
  if (!list.is_public && !isOwner) notFound()

  // List likes (table added in scripts/migrate-engagement.sql)
  let likeCount = 0
  let viewerLiked = false
  {
    const admin = createSupabaseAdminClient()
    const { count, error } = await admin
      .from('list_likes')
      .select('id', { count: 'exact', head: true })
      .eq('list_id', list.id)
    if (!error) {
      likeCount = count ?? 0
      if (viewerUserId) {
        const { data: mine } = await admin
          .from('list_likes')
          .select('id')
          .eq('list_id', list.id)
          .eq('user_id', viewerUserId)
          .maybeSingle()
        viewerLiked = !!mine
      }
    }
  }

  return (
    <div>
      {/* List header */}
      <div style={{
        borderBottom: '1px solid #2e2e2e',
        background: '#1a1a1a',
        padding: '40px 0 32px',
      }}>
        <div className="container">
          <div style={{ fontSize: '12px', color: '#525050', marginBottom: '16px', display: 'flex', gap: '6px' }}>
            <Link href="/lists" style={{ color: '#525050' }}>Lists</Link>
            <span>›</span>
            <Link href={`/members/${list.user?.username}`} style={{ color: '#525050' }}>
              {list.user?.username}
            </Link>
          </div>

          <h1 style={{
            fontFamily: 'Georgia, serif',
            fontSize: '26px',
            fontWeight: 700,
            color: '#eee8dc',
            marginBottom: '8px',
          }}>
            {list.name}
          </h1>

          {list.description && (
            <p style={{ fontSize: '14px', color: '#8a8278', lineHeight: 1.6, maxWidth: '600px', marginBottom: '12px' }}>
              {list.description}
            </p>
          )}

          <div style={{ fontSize: '13px', color: '#525050', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <span>
              by <Link href={`/members/${list.user?.username}`} style={{ color: '#c8946a', textDecoration: 'none' }}>
                {list.user?.username}
              </Link>
            </span>
            <span>·</span>
            <span>{entries.length} {entries.length === 1 ? 'match' : 'matches'}</span>
            <span>·</span>
            <span>{formatDate(list.created_at)}</span>
            {!list.is_public && <span>· Private</span>}
          </div>

          <div style={{ marginTop: '14px', display: 'flex', gap: '10px', alignItems: 'center' }}>
            <LikeListButton
              listId={list.id}
              initialLiked={viewerLiked}
              initialCount={likeCount}
              isLoggedIn={!!viewerUserId}
            />
            {list.is_public && (
              <ShareButton path={`/lists/${list.id}`} title={`${list.name} — 90X`} surface="list" />
            )}
          </div>
        </div>
      </div>

      <div className="container" style={{ padding: '36px 20px' }}>
        {/* Owner controls */}
        {isOwner && (
          <ListMatchManager listId={list.id} />
        )}

        {/* Match grid */}
        {entries.length > 0 ? (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '12px',
          }}>
            {entries.map((entry: any) => {
              const m = entry.match
              if (!m) return null
              const isFinished = m.status === 'finished'
              return (
                <div key={entry.id} style={{ position: 'relative' }}>
                  <Link href={`/match/${m.id}`} style={{ textDecoration: 'none' }}>
                    <div style={{
                      background: '#1e1e1e',
                      border: '1px solid #2e2e2e',
                      borderRadius: '5px',
                      padding: '14px 16px',
                    }}>
                      <div style={{ fontSize: '11px', color: '#525050', marginBottom: '6px' }}>
                        {m.season?.competition?.name} · {formatDate(m.kickoff_at)}
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 600, color: '#ddd8cc', marginBottom: '4px' }}>
                        {m.home_team?.name}
                      </div>
                      <div style={{ fontSize: '13px', color: '#8a8278', marginBottom: '4px' }}>
                        {isFinished ? `${m.home_score} – ${m.away_score}` : 'vs'}
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 600, color: '#ddd8cc' }}>
                        {m.away_team?.name}
                      </div>
                      {entry.note && (
                        <div style={{ fontSize: '12px', color: '#8a8278', marginTop: '8px', fontStyle: 'italic' }}>
                          &ldquo;{entry.note}&rdquo;
                        </div>
                      )}
                    </div>
                  </Link>
                  {isOwner && (
                    <RemoveFromListButton listId={list.id} matchId={m.id} />
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#525050', fontStyle: 'italic' }}>
            {isOwner ? 'Add some matches using the search above.' : 'This list has no matches yet.'}
          </div>
        )}
      </div>
    </div>
  )
}

