'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from '@/components/LocaleLink'
import LikeCommentButton from '@/components/LikeCommentButton'
import LikePostButton from '@/components/LikePostButton'
import ShareButton from '@/components/ShareButton'
import ReportButton, { type ReportButtonMessages } from '@/components/ReportButton'
import EditorialBadge from '@/components/EditorialBadge'
import { accentFor } from '@/lib/palette'
import type { FeedItem, FeedPageResult } from '@/lib/feed-types'

export type FeedTimelineMessages = {
  watched: string
  rated: string
  reviewed: string
  posted: string
  generalPost: string
  matchPost: string
  joinDiscussion: string
  reply: string
  sharePost: string
  copied: string
  statsReference: string
  lineupsReference: string
  loadingMore: string
  endOfFeed: string
  loadFailed: string
  report: ReportButtonMessages
}

function matchLabel(match: NonNullable<FeedItem['match']>) {
  if (match.home_score !== null && match.away_score !== null) {
    return `${match.home} ${match.home_score}–${match.away_score} ${match.away}`
  }
  return `${match.home} – ${match.away}`
}

function timestamp(value: string, locale: 'en' | 'tr') {
  return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function Avatar({ item }: { item: FeedItem }) {
  const color = accentFor(item.user.username)
  if (item.user.avatar_url) {
    return (
      <Image
        src={item.user.avatar_url}
        alt=""
        width={42}
        height={42}
        className="feed-avatar"
      />
    )
  }
  return (
    <span className="feed-avatar feed-avatar-fallback" style={{ background: color }}>
      {item.user.username.slice(0, 1).toUpperCase()}
    </span>
  )
}

function MatchContext({ match }: { match: NonNullable<FeedItem['match']> }) {
  return (
    <Link href={`/match/${match.id}`} className="feed-match-context">
      <span aria-hidden="true">⚽</span>
      <span>
        <strong>{matchLabel(match)}</strong>
        {match.competition && <small>{match.competition}</small>}
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

function FeedTimelineItem({
  item,
  locale,
  t,
}: {
  item: FeedItem
  locale: 'en' | 'tr'
  t: FeedTimelineMessages
}) {
  const compact = item.type === 'watched' || item.type === 'rated'
  const action = item.type === 'watched'
    ? t.watched
    : item.type === 'rated'
      ? t.rated
      : item.type === 'review'
        ? t.reviewed
        : t.posted

  return (
    <article className={`feed-timeline-item${compact ? ' is-compact' : ''}`}>
      <Link href={`/members/${item.user.username}`} className="feed-avatar-link">
        <Avatar item={item} />
      </Link>

      <div className="feed-item-content">
        <header className="feed-item-header">
          <Link href={`/members/${item.user.username}`}>
            <strong>{item.user.username}</strong>
            <span>@{item.user.username}</span>
          </Link>
          {item.user.is_editorial && <EditorialBadge />}
          <span aria-hidden="true">·</span>
          <time dateTime={item.at}>{timestamp(item.at, locale)}</time>
        </header>

        <div className="feed-item-kind">
          <span>{action}</span>
          {item.type === 'post' && (
            <span className={item.match ? 'feed-kind-match' : 'feed-kind-general'}>
              {item.match ? t.matchPost : t.generalPost}
            </span>
          )}
        </div>

        {item.body && <p className="feed-item-body">{item.body}</p>}

        {item.rating !== undefined && (
          <div className="feed-rating" aria-label={`${item.rating} / 5`}>
            {'★'.repeat(item.rating)}
            <span>{'★'.repeat(5 - item.rating)}</span>
          </div>
        )}

        {item.match && <MatchContext match={item.match} />}

        {item.match && item.matchReference && (
          <Link
            href={`/match/${item.match.id}?tab=${item.matchReference}`}
            className="feed-match-context"
          >
            <span aria-hidden="true">{item.matchReference === 'stats' ? '▥' : '☷'}</span>
            <span><strong>{item.matchReference === 'stats' ? t.statsReference : t.lineupsReference}</strong></span>
            <span aria-hidden="true">›</span>
          </Link>
        )}

        {(item.commentId || item.postId) && (
          <footer className="feed-item-actions">
            {item.commentId && (
              <>
                <LikeCommentButton
                  commentId={item.commentId}
                  initialCount={item.likes ?? 0}
                  initialLiked={item.likedByMe}
                />
                <ReportButton targetType="comment" targetId={item.commentId} t={t.report} />
              </>
            )}
            {item.postId && (
              <>
                <LikePostButton
                  postId={item.postId}
                  initialCount={item.likes ?? 0}
                  initialLiked={item.likedByMe}
                />
                <Link href={`/posts/${item.postId}`} className="feed-discussion-link">
                  <span aria-hidden="true">◇</span> {t.reply}
                </Link>
                <ShareButton
                  path={locale === 'tr' ? `/tr/posts/${item.postId}` : `/posts/${item.postId}`}
                  surface="feed_post"
                  label={t.sharePost}
                  copiedLabel={t.copied}
                  variant="text"
                />
                <ReportButton targetType="post" targetId={item.postId} t={t.report} />
              </>
            )}
            {item.type === 'review' && item.match && (
              <Link href={`/match/${item.match.id}`} className="feed-discussion-link">
                <span aria-hidden="true">◇</span> {t.joinDiscussion}
              </Link>
            )}
          </footer>
        )}
      </div>
    </article>
  )
}

export default function FeedTimeline({
  initialItems,
  initialCursor,
  tab,
  locale,
  t,
}: {
  initialItems: FeedItem[]
  initialCursor: string | null
  tab: 'following' | 'discover'
  locale: 'en' | 'tr'
  t: FeedTimelineMessages
}) {
  const [items, setItems] = useState(initialItems)
  const [cursor, setCursor] = useState(initialCursor)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const requestInFlight = useRef(false)

  const loadMore = useCallback(async () => {
    if (!cursor || requestInFlight.current) return
    requestInFlight.current = true
    setLoading(true)
    setFailed(false)
    try {
      const params = new URLSearchParams({ tab, cursor })
      const response = await fetch(`/api/feed?${params}`, { cache: 'no-store' })
      if (!response.ok) throw new Error('feed request failed')
      const page = await response.json() as FeedPageResult
      setItems(current => {
        const keys = new Set(current.map(item => item.key))
        return [...current, ...page.items.filter(item => !keys.has(item.key))]
      })
      setCursor(page.nextCursor)
    } catch {
      setFailed(true)
    } finally {
      requestInFlight.current = false
      setLoading(false)
    }
  }, [cursor, tab])

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || !cursor) return
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) loadMore()
    }, { rootMargin: '500px 0px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [cursor, loadMore])

  return (
    <div className="feed-timeline">
      {items.map(item => (
        <FeedTimelineItem key={item.key} item={item} locale={locale} t={t} />
      ))}

      <div ref={sentinelRef} className="feed-sentinel" aria-live="polite">
        {loading && <span className="feed-loading"><i aria-hidden="true" /> {t.loadingMore}</span>}
        {failed && <button type="button" onClick={loadMore}>{t.loadFailed}</button>}
        {!cursor && items.length > 0 && <span>{t.endOfFeed}</span>}
      </div>
    </div>
  )
}
