import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import Link from '@/components/LocaleLink'
import LikePostButton from '@/components/LikePostButton'
import PostComposer from '@/components/PostComposer'
import ShareButton from '@/components/ShareButton'
import ReportButton, { type ReportButtonMessages } from '@/components/ReportButton'
import EditorialBadge from '@/components/EditorialBadge'
import TrackOnMount from '@/components/TrackOnMount'
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import { defaultLocale, hasLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { localizedAlternates } from '@/lib/i18n/metadata'

export const dynamic = 'force-dynamic'

const POST_SELECT = `
  id, body, created_at, likes_count, parent_id, match_reference,
  user:users(id, username, avatar_url, is_editorial),
  match:matches(
    id, home_score, away_score,
    home_team:teams!matches_home_team_id_fkey(name),
    away_team:teams!matches_away_team_id_fkey(name)
  )
`

type PostRow = {
  id: string
  body: string
  created_at: string
  likes_count: number
  parent_id: string | null
  match_reference: 'stats' | 'lineups' | null
  user: { id: string; username: string; avatar_url: string | null; is_editorial?: boolean } | null
  match: {
    id: string
    home_score: number | null
    away_score: number | null
    home_team: { name: string } | null
    away_team: { name: string } | null
  } | null
}

async function getRootPost(id: string): Promise<PostRow | null> {
  const { data } = await createSupabaseAdminClient()
    .from('posts')
    .select(POST_SELECT)
    .eq('id', id)
    .is('parent_id', null)
    .maybeSingle()
  return data as unknown as PostRow | null
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; locale: string }>
}): Promise<Metadata> {
  const { id, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const post = await getRootPost(id)
  if (!post) return {}
  const author = post.user?.username ?? '90X'
  const title = `${author}: ${post.body.slice(0, 70)}`
  return {
    title,
    description: post.body,
    alternates: localizedAlternates(`/posts/${id}`, locale),
    openGraph: {
      type: 'article',
      title,
      description: post.body,
      url: locale === 'tr' ? `/tr/posts/${id}` : `/posts/${id}`,
    },
  }
}

function when(value: string, locale: 'en' | 'tr') {
  return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function PostAuthor({ post }: { post: PostRow }) {
  const username = post.user?.username ?? '90X'
  return (
    <Link href={`/members/${username}`} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      {post.user?.avatar_url ? (
        <Image src={post.user.avatar_url} alt="" width={40} height={40} style={{ borderRadius: '50%', objectFit: 'cover' }} />
      ) : (
        <span style={{ width: 40, height: 40, borderRadius: '50%', display: 'grid', placeItems: 'center', background: '#25313c', color: '#e8e0d8', fontWeight: 700 }}>
          {username.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span>
        <strong style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#e8e0d8' }}>
          {username}
          {post.user?.is_editorial && <EditorialBadge />}
        </strong>
        <small style={{ color: '#71818d' }}>@{username}</small>
      </span>
    </Link>
  )
}

function MatchLink({ post }: { post: PostRow }) {
  if (!post.match) return null
  const home = post.match.home_team?.name ?? '—'
  const away = post.match.away_team?.name ?? '—'
  const score = post.match.home_score !== null && post.match.away_score !== null
    ? `${home} ${post.match.home_score}–${post.match.away_score} ${away}`
    : `${home} – ${away}`
  return (
    <Link href={`/match/${post.match.id}`} style={{ display: 'block', marginTop: 18, padding: '12px 14px', border: '1px solid #2f3d48', borderRadius: 8, color: '#79c7c7', background: '#182129' }}>
      ⚽ {score}
    </Link>
  )
}

function PostCard({
  post,
  liked,
  locale,
  replyLabel,
  shareLabel,
  copiedLabel,
  reportLabels,
  compact = false,
}: {
  post: PostRow
  liked: boolean
  locale: 'en' | 'tr'
  replyLabel: string
  shareLabel: string
  copiedLabel: string
  reportLabels: ReportButtonMessages
  compact?: boolean
}) {
  return (
    <article style={{ padding: compact ? '18px 20px' : '24px', border: '1px solid #2b3944', borderRadius: compact ? 0 : 10, background: '#171f26', borderTop: compact ? 0 : undefined }}>
      <PostAuthor post={post} />
      <p style={{ margin: '16px 0 10px', color: '#dbe2e7', fontSize: compact ? 15 : 18, lineHeight: 1.65, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{post.body}</p>
      <time dateTime={post.created_at} style={{ color: '#71818d', fontSize: 12 }}>{when(post.created_at, locale)}</time>
      <MatchLink post={post} />
      {post.match && post.match_reference && (
        <Link
          href={`/match/${post.match.id}?tab=${post.match_reference}`}
          style={{ display: 'block', marginTop: 8, padding: '10px 14px', border: '1px solid rgba(79,191,191,0.35)', borderRadius: 8, color: '#79d4d1', background: 'rgba(79,191,191,0.08)', fontSize: 13 }}
        >
          {post.match_reference === 'stats' ? `▥ ${locale === 'tr' ? 'İstatistiklere referans verdi' : 'Referenced statistics'}` : `☷ ${locale === 'tr' ? 'Kadrolara referans verdi' : 'Referenced lineups'}`} →
        </Link>
      )}
      <footer style={{ display: 'flex', alignItems: 'center', gap: 20, marginTop: 18 }}>
        <LikePostButton postId={post.id} initialCount={post.likes_count} initialLiked={liked} />
        {!compact && <a href="#reply" style={{ color: '#8a9eac', fontSize: 13 }}>◇ {replyLabel}</a>}
        <ShareButton
          path={locale === 'tr' ? `/tr/posts/${post.id}` : `/posts/${post.id}`}
          surface={compact ? 'post_reply' : 'post_thread'}
          label={shareLabel}
          copiedLabel={copiedLabel}
          variant="text"
        />
        <ReportButton targetType="post" targetId={post.id} t={reportLabels} />
      </footer>
    </article>
  )
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ id: string; locale: string }>
}) {
  const { id, locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const f = dict.pages.feed
  const m = dict.pages.moderation
  const post = await getRootPost(id)
  if (!post) notFound()

  const [auth, repliesResult] = await Promise.all([
    createSupabaseServerClient(),
    createSupabaseAdminClient()
      .from('posts')
      .select(POST_SELECT)
      .eq('parent_id', id)
      .order('created_at', { ascending: true }),
  ])
  const { data: { user } } = await auth.auth.getUser()
  const replies = (repliesResult.data ?? []) as unknown as PostRow[]

  const allIds = [post.id, ...replies.map(reply => reply.id)]
  let likedIds = new Set<string>()
  if (user && allIds.length > 0) {
    const { data } = await createSupabaseAdminClient()
      .from('post_likes')
      .select('post_id')
      .eq('user_id', user.id)
      .in('post_id', allIds)
    likedIds = new Set((data ?? []).map(row => row.post_id))
  }

  return (
    <main style={{ minHeight: '70vh', padding: '42px 0 72px', background: 'linear-gradient(180deg, #111820 0%, #14181c 45%)' }}>
      <div className="container" style={{ maxWidth: 720 }}>
        <TrackOnMount event="post_detail_opened" props={{ post_id: post.id }} />
        <Link href="/feed" style={{ display: 'inline-block', marginBottom: 18, color: '#79c7c7', fontSize: 13 }}>← {f.title}</Link>
        <PostCard
          post={post}
          liked={likedIds.has(post.id)}
          locale={locale}
          replyLabel={f.reply}
          shareLabel={f.sharePost}
          copiedLabel={f.copied}
          reportLabels={m}
        />

        <section id="reply" aria-labelledby="replies-heading" style={{ marginTop: 26 }}>
          <h1 id="replies-heading" style={{ margin: '0 0 14px', color: '#e8e0d8', fontSize: 18 }}>
            {f.replies} <span style={{ color: '#71818d', fontWeight: 400 }}>({replies.length})</span>
          </h1>

          {user ? (
            <PostComposer
              parentId={post.id}
              t={{
                placeholder: f.composerPlaceholder,
                composerPrompts: f.composerPrompts,
                post: f.composerPost,
                tagMatch: f.composerTagMatch,
                removeTag: f.composerRemoveTag,
                replyPlaceholder: f.replyPlaceholder,
                reply: f.reply,
                error: f.composerError,
              }}
            />
          ) : (
            <p style={{ padding: 16, border: '1px solid #2b3944', borderRadius: 8, color: '#8a9eac' }}>
              <Link href="/login" style={{ color: '#79c7c7' }}>{f.signIn}</Link>{f.signInSuffix}
            </p>
          )}

          <div>
            {replies.map(reply => (
              <PostCard
                key={reply.id}
                post={reply}
                liked={likedIds.has(reply.id)}
                locale={locale}
                replyLabel={f.reply}
                shareLabel={f.sharePost}
                copiedLabel={f.copied}
                reportLabels={m}
                compact
              />
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}
