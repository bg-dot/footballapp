import type { Metadata } from 'next'
import { localizedAlternates } from '@/lib/i18n/metadata'
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import PostComposer from '@/components/PostComposer'
import FeedTimeline from '@/components/FeedTimeline'
import FollowSuggestions, {
  getFollowSuggestions,
  type SuggestedUser,
} from '@/components/FollowSuggestions'
import { getDiscoverFeedPage, getFollowingFeedPage, getHiddenUserIds } from '@/lib/feed-server'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import Link from '@/components/LocaleLink'
import TrackOnMount from '@/components/TrackOnMount'
import ActivationChecklist from '@/components/ActivationChecklist'


export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  return {
    title: locale === 'tr' ? 'Akış' : 'Feed',
    alternates: localizedAlternates('/feed', locale),
    
  }
}

export const dynamic = 'force-dynamic'

export default async function FeedPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ tab?: string; compose?: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const f = dict.pages.feed
  const { tab: requestedTab, compose } = await searchParams

  const authClient = await createSupabaseServerClient()
  const { data: { user } } = await authClient.auth.getUser()

  let followedIds: string[] = []
  let favoriteTeamId: string | null = null
  if (user) {
    const supabase = createSupabaseAdminClient()
    const [followResult, profileResult] = await Promise.all([
      supabase
        .from('user_follows')
        .select('following_id')
        .eq('follower_id', user.id),
      supabase
        .from('users')
        .select('favorite_team_id')
        .eq('id', user.id)
        .maybeSingle(),
    ])
    followedIds = (followResult.data ?? []).map(row => row.following_id)
    favoriteTeamId = profileResult.data?.favorite_team_id ?? null
  }
  const hiddenUserIds = await getHiddenUserIds(user?.id ?? null)

  const defaultTab: 'following' | 'discover' =
    user && followedIds.length > 0 ? 'following' : 'discover'
  const tab: 'following' | 'discover' =
    requestedTab === 'following'
      ? 'following'
      : requestedTab === 'discover'
        ? 'discover'
        : defaultTab

  const initialPage = tab === 'following'
    ? await getFollowingFeedPage({
        followedIds: user ? [...new Set([user.id, ...followedIds])] : followedIds,
        userId: user?.id ?? null,
        hiddenUserIds,
      })
    : await getDiscoverFeedPage({
        excludeIds: [],
        userId: user?.id ?? null,
        hiddenUserIds,
      })

  let suggestions: SuggestedUser[] = []
  if (user) {
    suggestions = await getFollowSuggestions(user.id, favoriteTeamId, 4, locale)
  }

  return (
    <main className="feed-page">
      <TrackOnMount event="feed_viewed" props={{ tab }} />
      <div className="feed-layout container">
        <section className="feed-column">
          {user && <ActivationChecklist t={dict.pages.activation} />}
          <header className="feed-topbar">
            <div>
              <h1 className="font-display">{f.title}</h1>
              <p>{tab === 'following' ? f.followingDesc : f.discoverDesc}</p>
            </div>
          </header>

          <nav className="feed-tabs" aria-label={f.title}>
            <Link
              href="/feed?tab=following"
              className={tab === 'following' ? 'is-active' : ''}
              aria-current={tab === 'following' ? 'page' : undefined}
            >
              <span>{f.following}</span>
            </Link>
            <Link
              href="/feed?tab=discover"
              className={tab === 'discover' ? 'is-active' : ''}
              aria-current={tab === 'discover' ? 'page' : undefined}
            >
              <span>{f.discover}</span>
            </Link>
          </nav>

          {user && (
            <div className="feed-composer-wrap">
              <PostComposer
                autoFocus={compose === '1'}
                t={{
                  placeholder: f.composerPlaceholder,
                  composerPrompts: f.composerPrompts,
                  post: f.composerPost,
                  tagMatch: f.composerTagMatch,
                  removeTag: f.composerRemoveTag,
                  error: f.composerError,
                  referTo: f.composerReferTo,
                  stats: f.composerStats,
                  lineups: f.composerLineups,
                }}
              />
            </div>
          )}

          {initialPage.items.length === 0 ? (
            <div className="feed-empty">
              <span aria-hidden="true">◇</span>
              {tab === 'following' ? (
                user ? (
                  <p>
                    {f.emptyFollowingPrefix}
                    <Link href="/feed?tab=discover">{f.browseDiscover}</Link>
                    {f.emptyFollowingSuffix}
                  </p>
                ) : (
                  <p><Link href="/login">{f.signIn}</Link>{f.signInSuffix}</p>
                )
              ) : (
                <p>{f.emptyDiscover}</p>
              )}
            </div>
          ) : (
            <FeedTimeline
              key={tab}
              initialItems={initialPage.items}
              initialCursor={initialPage.nextCursor}
              tab={tab}
              locale={locale}
              t={{
                watched: f.watched,
                rated: f.rated,
                reviewed: f.reviewed,
                posted: f.posted,
                generalPost: f.generalPost,
                matchPost: f.matchPost,
                joinDiscussion: f.joinDiscussion,
                reply: f.reply,
                sharePost: f.sharePost,
                copied: f.copied,
                statsReference: f.statsReference,
                lineupsReference: f.lineupsReference,
                loadingMore: f.loadingMore,
                endOfFeed: f.endOfFeed,
                loadFailed: f.loadFailed,
                report: dict.pages.moderation,
              }}
            />
          )}
        </section>

        <aside className="feed-sidebar">
          {suggestions.length > 0 && (
            <div className="feed-sidebar-card">
              <h2>{f.peopleToFollow}</h2>
              <FollowSuggestions users={suggestions} />
            </div>
          )}
          <div className="feed-sidebar-note">
            <strong>{f.discoverMixTitle}</strong>
            <p>{f.discoverMixBody}</p>
          </div>
        </aside>
      </div>
    </main>
  )
}
