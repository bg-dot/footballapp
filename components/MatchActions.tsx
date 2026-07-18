'use client'
import { useState } from 'react'
import { timeAgo } from '@/lib/format'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import type { TicketData } from './MatchTicket'
import StarRow from './StarRow'
import { track } from '@/lib/analytics'
import { t as interpolate } from '@/lib/i18n/interpolate'

// The ticket canvas only ever renders once a user opens it (ticketOpen
// state below) — code-split so its weight isn't in every match page's
// initial bundle. Canvas-based, browser-only, so no SSR to do here anyway.
const MatchTicket = dynamic(() => import('./MatchTicket'), { ssr: false })

export type MatchActionsMessages = {
  signIn: string
  signInSuffix: string
  like: string
  liked: string
  watchlist: string
  watchlisted: string
  watched: string
  markAsWatched: string
  atStadium: string
  wasThere: string
  yourRating: string
  saving: string
  hideTicket: string
  viewTicket: string
  allMyTickets: string
  nameOrUsername: string
  save: string
  cancel: string
  watchedWith: string
  edit: string
  addWatchedWith: string
  reviewPlaceholder: string
  posting: string
  postReview: string
  noReviews: string
  signInToReview: string
  anonymous: string
  reply: string
  replyToPlaceholder: string
  replyToGeneric: string
  saved: string
  failedToSaveRating: string
  networkErrorTryAgain: string
}

type Comment = {
  id: string
  body: string
  created_at: string
  likes_count: number
  user: { username: string; avatar_url: string | null } | null
  replies?: Comment[]
  // author's 2-10 rating for this match, attached server-side — Letterboxd
  // pairs every review with its author's stars
  authorRating?: number | null
}


// ─── SVG Icons ─────────────────────────────────────────────────────────────────
function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="18" height="20" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  )
}

function CheckIcon({ checked }: { checked: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={checked ? 2.5 : 2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      {checked && <polyline points="22 4 12 14.01 9 11.01" />}
      {!checked && <polyline points="9 11 12 14 22 4" opacity="0.4" />}
    </svg>
  )
}

// ─── Star rating picker ────────────────────────────────────────────────────────
function StarPicker({
  value,
  onChange,
  loading,
  savingLabel,
}: {
  value: number | null
  onChange: (v: number) => void
  loading: boolean
  savingLabel: string
}) {
  const [hovered, setHovered] = useState<number | null>(null)
  const active = hovered ?? value

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
      {[1, 2, 3, 4, 5].map(i => (
        <button
          key={i}
          onClick={() => !loading && onChange(i)}
          onMouseEnter={() => setHovered(i)}
          onMouseLeave={() => setHovered(null)}
          style={{
            background: 'none',
            border: 'none',
            padding: '2px',
            cursor: loading ? 'not-allowed' : 'pointer',
            lineHeight: 1,
            color: active !== null && i <= active ? '#e8b830' : '#2e2e2e',
            transition: 'color 0.1s, transform 0.1s',
            transform: hovered !== null && i <= hovered ? 'scale(1.15)' : 'scale(1)',
            display: 'flex',
          }}
        >
          <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        </button>
      ))}
      {value !== null && (
        <span style={{ fontSize: '12px', color: '#8a8278', marginLeft: '8px' }}>
          {loading ? savingLabel : `${value}/5`}
        </span>
      )}
    </div>
  )
}

// ─── Icon action button ────────────────────────────────────────────────────────
function IconBtn({
  active,
  activeColor,
  activeBg,
  activeBorder,
  icon,
  label,
  activeLabel,
  loading,
  onClick,
}: {
  active: boolean
  activeColor: string
  activeBg: string
  activeBorder: string
  icon: React.ReactNode
  label: string
  activeLabel: string
  loading: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '6px',
        padding: '14px 8px',
        borderRadius: '8px',
        fontSize: '12px',
        fontWeight: 600,
        cursor: loading ? 'not-allowed' : 'pointer',
        opacity: loading ? 0.5 : 1,
        transition: 'all 0.15s',
        background: active ? activeBg : '#1a1a1a',
        color: active ? activeColor : '#5a5858',
        border: `1px solid ${active ? activeBorder : '#282828'}`,
        letterSpacing: '0.03em',
      }}
    >
      {icon}
      {active ? activeLabel : label}
    </button>
  )
}

// ─── Main component ────────────────────────────────────────────────────────────
export default function MatchActions({
  matchId,
  isLoggedIn,
  username,
  initialRating,
  initialLogged,
  initialWatchlisted,
  initialLiked,
  initialAttended = false,
  initialAttendedWith = null,
  initialComments,
  initialLikedCommentIds = [],
  ticket = null,
  t,
}: {
  matchId: string
  isLoggedIn: boolean
  username: string | null
  initialRating: number | null
  initialLogged: boolean
  initialWatchlisted: boolean
  initialLiked: boolean
  initialAttended?: boolean
  initialAttendedWith?: { name: string; isUser: boolean } | null
  initialComments: Comment[]
  initialLikedCommentIds?: string[]
  ticket?: TicketData | null
  t: MatchActionsMessages
}) {
  const toDisplay = (v: number | null) => v !== null ? Math.round(v / 2) : null
  const toStore = (v: number) => v * 2

  const [displayRating, setDisplayRating] = useState<number | null>(toDisplay(initialRating))
  const [isLogged, setIsLogged] = useState(initialLogged)
  const [isWatchlisted, setIsWatchlisted] = useState(initialWatchlisted)
  const [isLiked, setIsLiked] = useState(initialLiked)
  const [isAttended, setIsAttended] = useState(initialAttended)
  const [attendedWith, setAttendedWith] = useState(initialAttendedWith)
  const [withInput, setWithInput] = useState('')
  const [withEditing, setWithEditing] = useState(false)
  const [withSaving, setWithSaving] = useState(false)
  const [attendLoading, setAttendLoading] = useState(false)
  const [ticketOpen, setTicketOpen] = useState(false)
  const [comments, setComments] = useState<Comment[]>(initialComments)
  const [reviewText, setReviewText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [likedComments, setLikedComments] = useState<Set<string>>(new Set(initialLikedCommentIds))
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')
  const [replySubmitting, setReplySubmitting] = useState(false)
  const [logLoading, setLogLoading] = useState(false)
  const [watchlistLoading, setWatchlistLoading] = useState(false)
  const [likeLoading, setLikeLoading] = useState(false)
  const [ratingLoading, setRatingLoading] = useState(false)
  const [ratingError, setRatingError] = useState<string | null>(null)

  async function handleRate(stars: number) {
    if (ratingLoading) return
    const prev = displayRating
    setDisplayRating(stars)
    setRatingError(null)
    setRatingLoading(true)
    try {
      const res = await fetch('/api/rate-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match_id: matchId, rating: toStore(stars) }),
      })
      if (!res.ok) {
        const json = await res.json()
        setDisplayRating(prev)
        setRatingError(json.error ?? t.failedToSaveRating)
      } else {
        track('rate_match', { stars })
      }
    } catch {
      setDisplayRating(prev)
      setRatingError(t.networkErrorTryAgain)
    }
    setRatingLoading(false)
  }

  async function handleLog() {
    if (logLoading) return
    setLogLoading(true)
    const res = await fetch('/api/log-match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId }),
    })
    const json = await res.json()
    if (json.logged) track('log_match')
    setIsLogged(json.logged)
    setLogLoading(false)
  }

  async function handleWatchlist() {
    if (watchlistLoading) return
    setWatchlistLoading(true)
    const res = await fetch('/api/watchlist-match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId }),
    })
    const json = await res.json()
    setIsWatchlisted(json.watchlisted)
    setWatchlistLoading(false)
  }

  async function handleLike() {
    if (likeLoading) return
    setLikeLoading(true)
    const res = await fetch('/api/like-match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId }),
    })
    const json = await res.json()
    setIsLiked(json.liked)
    setLikeLoading(false)
  }

  function bumpCommentLikes(id: string, delta: number) {
    setComments(prev => prev.map(c => {
      if (c.id === id) return { ...c, likes_count: Math.max(0, c.likes_count + delta) }
      if (c.replies?.some(r => r.id === id)) {
        return {
          ...c,
          replies: c.replies.map(r =>
            r.id === id ? { ...r, likes_count: Math.max(0, r.likes_count + delta) } : r
          ),
        }
      }
      return c
    }))
  }

  async function handleCommentLike(id: string) {
    const wasLiked = likedComments.has(id)
    // optimistic
    setLikedComments(prev => {
      const next = new Set(prev)
      if (wasLiked) next.delete(id)
      else next.add(id)
      return next
    })
    bumpCommentLikes(id, wasLiked ? -1 : 1)
    try {
      const res = await fetch('/api/like-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment_id: id }),
      })
      if (!res.ok) throw new Error()
    } catch {
      // revert
      setLikedComments(prev => {
        const next = new Set(prev)
        if (wasLiked) next.add(id)
        else next.delete(id)
        return next
      })
      bumpCommentLikes(id, wasLiked ? 1 : -1)
    }
  }

  async function handleReply(parentId: string) {
    if (!replyText.trim() || replySubmitting) return
    setReplySubmitting(true)
    const res = await fetch('/api/add-comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId, body: replyText, parent_id: parentId }),
    })
    const json = await res.json()
    if (json.comment) {
      setComments(prev => prev.map(c =>
        c.id === parentId
          ? {
              ...c,
              replies: [
                ...(c.replies ?? []),
                { ...json.comment, user: { username: username || 'you', avatar_url: null } },
              ],
            }
          : c
      ))
      setReplyText('')
      setReplyingTo(null)
    }
    setReplySubmitting(false)
  }

  const commentListProps = {
    comments,
    isLoggedIn,
    likedComments,
    onLike: handleCommentLike,
    replyingTo,
    onReplyToggle: (id: string | null) => { setReplyingTo(id); setReplyText('') },
    replyText,
    onReplyTextChange: setReplyText,
    onReplySubmit: handleReply,
    replySubmitting,
    t,
  }

  async function handleAttend() {
    if (attendLoading) return
    setAttendLoading(true)
    const res = await fetch('/api/attend-match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId }),
    })
    const json = await res.json()
    if (res.ok) {
      setIsAttended(json.attended)
      if (json.logged) setIsLogged(true)
      if (!json.attended) setAttendedWith(null)
    }
    setAttendLoading(false)
  }

  async function saveWatchedWith() {
    if (withSaving) return
    setWithSaving(true)
    const name = withInput.trim() || null
    const res = await fetch('/api/attend-match', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId, with_name: name }),
    })
    if (res.ok) {
      const json = await res.json()
      setAttendedWith(json.with_name ? { name: json.with_name, isUser: json.is_user } : null)
      setWithEditing(false)
      setWithInput('')
    }
    setWithSaving(false)
  }

  async function handleComment(e: React.FormEvent) {
    e.preventDefault()
    if (!reviewText.trim() || submitting) return
    setSubmitting(true)
    const res = await fetch('/api/add-comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId, body: reviewText }),
    })
    const json = await res.json()
    if (json.comment) {
      setComments(prev => [
        { ...json.comment, user: { username: username || 'you', avatar_url: null } },
        ...prev,
      ])
      setReviewText('')
      track('comment_added')
    }
    setSubmitting(false)
  }

  if (!isLoggedIn) {
    return (
      <>
        <div style={{
          background: '#181818',
          border: '1px solid #242424',
          borderRadius: '10px',
          padding: '20px 24px',
          marginBottom: '36px',
        }}>
          <div style={{ fontSize: '13px', color: '#5a5858', marginBottom: '16px' }}>
            <Link href="/login" style={{ color: '#c8782a', fontWeight: 600 }}>{t.signIn}</Link>
            <span style={{ color: '#3a3a3a' }}> {t.signInSuffix}</span>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            {[
              { icon: <HeartIcon filled={false} />, label: t.like },
              { icon: <BookmarkIcon filled={false} />, label: t.watchlist },
              { icon: <CheckIcon checked={false} />, label: t.watched },
              { icon: <span style={{ fontSize: '20px', lineHeight: 1 }}>🏟️</span>, label: t.atStadium },
            ].map(({ icon, label }) => (
              <div key={label} style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '6px',
                padding: '14px 8px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 600,
                color: '#2e2e2e',
                background: '#141414',
                border: '1px solid #222',
                letterSpacing: '0.03em',
              }}>
                {icon}
                {label}
              </div>
            ))}
          </div>
        </div>

        <div style={{
          background: '#161616',
          border: '1px solid #242424',
          borderRadius: '6px',
          padding: '12px 14px',
          marginBottom: '20px',
          fontSize: '13px',
          color: '#525050',
          fontStyle: 'italic',
        }}>
          <Link href="/login" style={{ color: '#c8782a' }}>{t.signIn}</Link>{t.signInToReview}
        </div>

        <CommentList {...commentListProps} />
      </>
    )
  }

  return (
    <>
      {/* Rate + Actions box */}
      <div style={{
        background: '#181818',
        border: '1px solid #242424',
        borderRadius: '10px',
        padding: '20px 24px',
        marginBottom: '36px',
      }}>
        {/* Rating row */}
        <div style={{ marginBottom: '16px', paddingBottom: '16px', borderBottom: '1px solid #242424' }}>
          <div style={{
            fontSize: '10px',
            color: '#5a5858',
            marginBottom: '10px',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
            fontWeight: 700,
          }}>
            {t.yourRating}
          </div>
          <StarPicker value={displayRating} onChange={handleRate} loading={ratingLoading} savingLabel={t.saving} />
          {ratingError && (
            <div style={{ fontSize: '11px', color: '#d06858', marginTop: '4px' }}>{ratingError}</div>
          )}
        </div>

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: '8px' }}>
          <IconBtn
            active={isLiked}
            activeColor='#f06080'
            activeBg='rgba(220,60,90,0.1)'
            activeBorder='rgba(220,60,90,0.35)'
            icon={<HeartIcon filled={isLiked} />}
            label={t.like}
            activeLabel={t.liked}
            loading={likeLoading}
            onClick={handleLike}
          />
          <IconBtn
            active={isWatchlisted}
            activeColor='#7ab4f0'
            activeBg='rgba(80,130,220,0.1)'
            activeBorder='rgba(80,130,220,0.35)'
            icon={<BookmarkIcon filled={isWatchlisted} />}
            label={t.watchlist}
            activeLabel={t.watchlisted}
            loading={watchlistLoading}
            onClick={handleWatchlist}
          />
          <IconBtn
            active={isLogged}
            activeColor='#6dc86b'
            activeBg='rgba(45,100,43,0.15)'
            activeBorder='rgba(45,100,43,0.45)'
            icon={<CheckIcon checked={isLogged} />}
            label={t.watched}
            activeLabel={t.watched}
            loading={logLoading}
            onClick={handleLog}
          />
          <IconBtn
            active={isAttended}
            activeColor='#c8a040'
            activeBg='rgba(200,160,64,0.12)'
            activeBorder='rgba(200,160,64,0.4)'
            icon={<span style={{ fontSize: '20px', lineHeight: 1 }}>🏟️</span>}
            label={t.atStadium}
            activeLabel={t.wasThere}
            loading={attendLoading}
            onClick={handleAttend}
          />
        </div>

        {/* Digital ticket for matches watched at the stadium */}
        {isAttended && ticket && (
          <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #242424' }}>
            <button
              onClick={() => setTicketOpen(o => !o)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                fontSize: '13px',
                fontWeight: 600,
                color: '#c8a040',
                cursor: 'pointer',
              }}
            >
              🎟 {ticketOpen ? t.hideTicket : t.viewTicket}
            </button>
            <Link href="/tickets" style={{ float: 'right', fontSize: '12px', color: '#8a8278' }}>
              {t.allMyTickets}
            </Link>

            {/* Who did you watch it with? (optional, can be another 90X user) */}
            <div style={{ marginTop: '10px', fontSize: '12px', color: '#8a8278' }}>
              {withEditing ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    value={withInput}
                    onChange={e => setWithInput(e.target.value)}
                    placeholder={t.nameOrUsername}
                    maxLength={50}
                    autoFocus
                    style={{
                      background: '#161616', border: '1px solid #3a3a3a', borderRadius: '3px',
                      padding: '4px 8px', fontSize: '12px', color: '#ddd8cc', outline: 'none', width: '160px',
                    }}
                  />
                  <button
                    onClick={saveWatchedWith}
                    disabled={withSaving}
                    style={{
                      background: '#c8782a', color: '#1a1a1a', border: 'none', borderRadius: '3px',
                      padding: '4px 10px', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                    }}
                  >
                    {withSaving ? '…' : t.save}
                  </button>
                  <button
                    onClick={() => { setWithEditing(false); setWithInput('') }}
                    style={{ background: 'none', border: 'none', color: '#525050', fontSize: '11px', cursor: 'pointer' }}
                  >
                    {t.cancel}
                  </button>
                </span>
              ) : attendedWith ? (
                <span>
                  {t.watchedWith}{' '}
                  {attendedWith.isUser ? (
                    <Link href={`/members/${attendedWith.name}`} style={{ color: '#c8946a', fontWeight: 600 }}>
                      @{attendedWith.name}
                    </Link>
                  ) : (
                    <span style={{ color: '#ddd8cc' }}>{attendedWith.name}</span>
                  )}
                  {' '}·{' '}
                  <button
                    onClick={() => { setWithEditing(true); setWithInput(attendedWith.name) }}
                    style={{ background: 'none', border: 'none', color: '#525050', fontSize: '12px', cursor: 'pointer', padding: 0 }}
                  >
                    {t.edit}
                  </button>
                </span>
              ) : (
                <button
                  onClick={() => setWithEditing(true)}
                  style={{ background: 'none', border: 'none', color: '#8a8278', fontSize: '12px', cursor: 'pointer', padding: 0 }}
                >
                  {t.addWatchedWith}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {isAttended && ticket && ticketOpen && (
        <MatchTicket ticket={{ ...ticket, withName: attendedWith?.name ?? null, withIsUser: attendedWith?.isUser ?? false }} />
      )}

      {/* Write review */}
      <form onSubmit={handleComment} style={{ marginBottom: '20px' }}>
        <textarea
          value={reviewText}
          onChange={e => setReviewText(e.target.value)}
          placeholder={t.reviewPlaceholder}
          rows={3}
          style={{
            width: '100%',
            background: '#161616',
            border: '1px solid #2e2e2e',
            borderRadius: '6px',
            padding: '10px 12px',
            fontSize: '14px',
            color: '#ddd8cc',
            resize: 'vertical',
            outline: 'none',
            boxSizing: 'border-box',
            fontFamily: 'inherit',
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
          <button
            type="submit"
            disabled={!reviewText.trim() || submitting}
            style={{
              background: '#c8782a',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              padding: '7px 18px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: !reviewText.trim() || submitting ? 'not-allowed' : 'pointer',
              opacity: !reviewText.trim() || submitting ? 0.5 : 1,
            }}
          >
            {submitting ? t.posting : t.postReview}
          </button>
        </div>
      </form>

      <CommentList {...commentListProps} />
    </>
  )
}

function CommentHeader({ c, t }: { c: Comment; t: MatchActionsMessages }) {
  const stars = c.authorRating != null ? Math.round(c.authorRating / 2) : null
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
      <Link href={`/members/${c.user?.username ?? ''}`} style={{ fontSize: '13px', fontWeight: 600, color: '#c8946a' }}>
        {c.user?.username || t.anonymous}
      </Link>
      {stars !== null && <StarRow stars={stars} />}
      <span style={{ fontSize: '11px', color: '#525050' }}>
        {timeAgo(c.created_at)}
      </span>
    </div>
  )
}

function LikeButton({
  comment,
  liked,
  isLoggedIn,
  onLike,
}: {
  comment: Comment
  liked: boolean
  isLoggedIn: boolean
  onLike: (id: string) => void
}) {
  return (
    <button
      onClick={() => isLoggedIn && onLike(comment.id)}
      style={{
        background: 'none',
        border: 'none',
        padding: 0,
        fontSize: '12px',
        color: liked ? '#f06080' : '#525050',
        cursor: isLoggedIn ? 'pointer' : 'default',
        fontWeight: liked ? 600 : 400,
      }}
    >
      {liked ? '♥' : '♡'} {comment.likes_count}
    </button>
  )
}

function CommentList({
  comments,
  isLoggedIn,
  likedComments,
  onLike,
  replyingTo,
  onReplyToggle,
  replyText,
  onReplyTextChange,
  onReplySubmit,
  replySubmitting,
  t,
}: {
  comments: Comment[]
  isLoggedIn: boolean
  likedComments: Set<string>
  onLike: (id: string) => void
  replyingTo: string | null
  onReplyToggle: (id: string | null) => void
  replyText: string
  onReplyTextChange: (v: string) => void
  onReplySubmit: (parentId: string) => void
  replySubmitting: boolean
  t: MatchActionsMessages
}) {
  if (comments.length === 0) {
    return (
      <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic', padding: '8px 0' }}>
        {t.noReviews}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {comments.map(c => (
        <div key={c.id} style={{ padding: '16px 0', borderBottom: '1px solid #222' }}>
          <CommentHeader c={c} t={t} />
          <p style={{ fontSize: '14px', color: '#b8b4aa', lineHeight: 1.65, margin: 0 }}>
            {c.body}
          </p>
          <div style={{ marginTop: '8px', display: 'flex', gap: '16px', alignItems: 'center' }}>
            <LikeButton comment={c} liked={likedComments.has(c.id)} isLoggedIn={isLoggedIn} onLike={onLike} />
            {isLoggedIn && (
              <button
                onClick={() => onReplyToggle(replyingTo === c.id ? null : c.id)}
                style={{ background: 'none', border: 'none', padding: 0, fontSize: '12px', color: '#6a6260', cursor: 'pointer' }}
              >
                {replyingTo === c.id ? t.cancel : t.reply}
              </button>
            )}
          </div>

          {/* Reply form */}
          {replyingTo === c.id && (
            <div style={{ marginTop: '10px', marginLeft: '16px' }}>
              <textarea
                value={replyText}
                onChange={e => onReplyTextChange(e.target.value)}
                placeholder={interpolate(t.replyToPlaceholder, { username: c.user?.username ?? t.replyToGeneric })}
                rows={2}
                autoFocus
                style={{
                  width: '100%', background: '#161616', border: '1px solid #2e2e2e',
                  borderRadius: '6px', padding: '8px 10px', fontSize: '13px',
                  color: '#ddd8cc', resize: 'vertical', outline: 'none',
                  boxSizing: 'border-box', fontFamily: 'inherit',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
                <button
                  onClick={() => onReplySubmit(c.id)}
                  disabled={!replyText.trim() || replySubmitting}
                  style={{
                    background: '#c8782a', color: '#fff', border: 'none', borderRadius: '4px',
                    padding: '5px 14px', fontSize: '12px', fontWeight: 600,
                    cursor: !replyText.trim() || replySubmitting ? 'not-allowed' : 'pointer',
                    opacity: !replyText.trim() || replySubmitting ? 0.5 : 1,
                  }}
                >
                  {replySubmitting ? t.posting : t.reply}
                </button>
              </div>
            </div>
          )}

          {/* Replies */}
          {(c.replies?.length ?? 0) > 0 && (
            <div style={{ marginTop: '10px', marginLeft: '16px', borderLeft: '2px solid #2a2a2a', paddingLeft: '14px' }}>
              {c.replies!.map(r => (
                <div key={r.id} style={{ padding: '8px 0' }}>
                  <CommentHeader c={r} t={t} />
                  <p style={{ fontSize: '13px', color: '#b8b4aa', lineHeight: 1.6, margin: 0 }}>
                    {r.body}
                  </p>
                  <div style={{ marginTop: '4px' }}>
                    <LikeButton comment={r} liked={likedComments.has(r.id)} isLoggedIn={isLoggedIn} onLike={onLike} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ─── Sidebar actions ───────────────────────────────────────────────────────────
export function SidebarLogButton({
  matchId,
  initialLogged,
  initialWatchlisted,
  initialLiked,
  t,
}: {
  matchId: string
  initialLogged: boolean
  initialWatchlisted?: boolean
  initialLiked?: boolean
  t: Pick<MatchActionsMessages, 'watched' | 'markAsWatched' | 'like' | 'liked' | 'watchlist' | 'saved'>
}) {
  const [isLogged, setIsLogged] = useState(initialLogged)
  const [isWatchlisted, setIsWatchlisted] = useState(initialWatchlisted ?? false)
  const [isLiked, setIsLiked] = useState(initialLiked ?? false)
  const [logLoading, setLogLoading] = useState(false)
  const [watchlistLoading, setWatchlistLoading] = useState(false)
  const [likeLoading, setLikeLoading] = useState(false)

  async function toggle(
    endpoint: string,
    key: string,
    setter: (v: boolean) => void,
    setLoading: (v: boolean) => void
  ) {
    setLoading(true)
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match_id: matchId }),
    })
    const json = await res.json()
    setter(json[key])
    setLoading(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <button
        onClick={() => toggle('/api/log-match', 'logged', setIsLogged, setLogLoading)}
        disabled={logLoading}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          width: '100%',
          background: isLogged ? 'rgba(45,100,43,0.2)' : '#c8782a',
          color: isLogged ? '#6dc86b' : '#fff',
          border: isLogged ? '1px solid rgba(45,100,43,0.5)' : 'none',
          borderRadius: '6px',
          padding: '9px 16px',
          fontSize: '13px',
          fontWeight: 600,
          cursor: logLoading ? 'not-allowed' : 'pointer',
          opacity: logLoading ? 0.6 : 1,
          transition: 'all 0.15s',
        }}
      >
        <CheckIcon checked={isLogged} />
        {isLogged ? t.watched : t.markAsWatched}
      </button>

      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          onClick={() => toggle('/api/like-match', 'liked', setIsLiked, setLikeLoading)}
          disabled={likeLoading}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            padding: '8px',
            borderRadius: '6px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: likeLoading ? 'not-allowed' : 'pointer',
            opacity: likeLoading ? 0.6 : 1,
            transition: 'all 0.15s',
            background: isLiked ? 'rgba(220,60,90,0.1)' : '#1a1a1a',
            color: isLiked ? '#f06080' : '#6a6260',
            border: `1px solid ${isLiked ? 'rgba(220,60,90,0.35)' : '#2e2e2e'}`,
          }}
        >
          <HeartIcon filled={isLiked} />
          {isLiked ? t.liked : t.like}
        </button>
        <button
          onClick={() => toggle('/api/watchlist-match', 'watchlisted', setIsWatchlisted, setWatchlistLoading)}
          disabled={watchlistLoading}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            padding: '8px',
            borderRadius: '6px',
            fontSize: '12px',
            fontWeight: 600,
            cursor: watchlistLoading ? 'not-allowed' : 'pointer',
            opacity: watchlistLoading ? 0.6 : 1,
            transition: 'all 0.15s',
            background: isWatchlisted ? 'rgba(80,130,220,0.1)' : '#1a1a1a',
            color: isWatchlisted ? '#7ab4f0' : '#6a6260',
            border: `1px solid ${isWatchlisted ? 'rgba(80,130,220,0.35)' : '#2e2e2e'}`,
          }}
        >
          <BookmarkIcon filled={isWatchlisted} />
          {isWatchlisted ? t.saved : t.watchlist}
        </button>
      </div>
    </div>
  )
}
