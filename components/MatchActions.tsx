'use client'
import { useState } from 'react'
import Link from 'next/link'

type Comment = {
  id: string
  body: string
  created_at: string
  likes_count: number
  user: { username: string; avatar_url: string | null } | null
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime()
  const d = Math.floor(diff / 86400000)
  const h = Math.floor(diff / 3600000)
  if (d > 0) return `${d}d ago`
  if (h > 0) return `${h}h ago`
  return 'just now'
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
}: {
  value: number | null
  onChange: (v: number) => void
  loading: boolean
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
          {loading ? 'Saving…' : `${value}/5`}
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
  initialComments,
}: {
  matchId: string
  isLoggedIn: boolean
  username: string | null
  initialRating: number | null
  initialLogged: boolean
  initialWatchlisted: boolean
  initialLiked: boolean
  initialComments: Comment[]
}) {
  const toDisplay = (v: number | null) => v !== null ? Math.round(v / 2) : null
  const toStore = (v: number) => v * 2

  const [displayRating, setDisplayRating] = useState<number | null>(toDisplay(initialRating))
  const [isLogged, setIsLogged] = useState(initialLogged)
  const [isWatchlisted, setIsWatchlisted] = useState(initialWatchlisted)
  const [isLiked, setIsLiked] = useState(initialLiked)
  const [comments, setComments] = useState<Comment[]>(initialComments)
  const [reviewText, setReviewText] = useState('')
  const [submitting, setSubmitting] = useState(false)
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
        setRatingError(json.error ?? 'Failed to save rating')
      }
    } catch {
      setDisplayRating(prev)
      setRatingError('Network error — try again')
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
            <Link href="/login" style={{ color: '#c8782a', fontWeight: 600 }}>Sign in</Link>
            <span style={{ color: '#3a3a3a' }}> to rate, log, and interact with this match</span>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            {[
              { icon: <HeartIcon filled={false} />, label: 'Like' },
              { icon: <BookmarkIcon filled={false} />, label: 'Watchlist' },
              { icon: <CheckIcon checked={false} />, label: 'Watched' },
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
          <Link href="/login" style={{ color: '#c8782a' }}>Sign in</Link> to leave a review...
        </div>

        <CommentList comments={comments} />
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
            Your rating
          </div>
          <StarPicker value={displayRating} onChange={handleRate} loading={ratingLoading} />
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
            label='Like'
            activeLabel='Liked'
            loading={likeLoading}
            onClick={handleLike}
          />
          <IconBtn
            active={isWatchlisted}
            activeColor='#7ab4f0'
            activeBg='rgba(80,130,220,0.1)'
            activeBorder='rgba(80,130,220,0.35)'
            icon={<BookmarkIcon filled={isWatchlisted} />}
            label='Watchlist'
            activeLabel='Watchlisted'
            loading={watchlistLoading}
            onClick={handleWatchlist}
          />
          <IconBtn
            active={isLogged}
            activeColor='#6dc86b'
            activeBg='rgba(45,100,43,0.15)'
            activeBorder='rgba(45,100,43,0.45)'
            icon={<CheckIcon checked={isLogged} />}
            label='Watched'
            activeLabel='Watched'
            loading={logLoading}
            onClick={handleLog}
          />
        </div>
      </div>

      {/* Write review */}
      <form onSubmit={handleComment} style={{ marginBottom: '20px' }}>
        <textarea
          value={reviewText}
          onChange={e => setReviewText(e.target.value)}
          placeholder="Write a review…"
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
            {submitting ? 'Posting…' : 'Post review'}
          </button>
        </div>
      </form>

      <CommentList comments={comments} />
    </>
  )
}

function CommentList({ comments }: { comments: Comment[] }) {
  if (comments.length === 0) {
    return (
      <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic', padding: '8px 0' }}>
        No reviews yet — be the first.
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {comments.map(c => (
        <div key={c.id} style={{ padding: '16px 0', borderBottom: '1px solid #222' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginBottom: '6px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#c8946a' }}>
              {c.user?.username || 'anonymous'}
            </span>
            <span style={{ fontSize: '11px', color: '#525050' }}>
              {timeAgo(c.created_at)}
            </span>
          </div>
          <p style={{ fontSize: '14px', color: '#b8b4aa', lineHeight: 1.65, margin: 0 }}>
            {c.body}
          </p>
          <div style={{ marginTop: '8px' }}>
            <span style={{ fontSize: '12px', color: '#525050' }}>♥ {c.likes_count}</span>
          </div>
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
}: {
  matchId: string
  initialLogged: boolean
  initialWatchlisted?: boolean
  initialLiked?: boolean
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
        {isLogged ? 'Watched' : 'Mark as watched'}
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
          {isLiked ? 'Liked' : 'Like'}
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
          {isWatchlisted ? 'Saved' : 'Watchlist'}
        </button>
      </div>
    </div>
  )
}
