'use client'
import { useState } from 'react'
import Link from '@/components/LocaleLink'
import { track } from '@/lib/analytics'
import { buildShareText } from '@/lib/daily-share'
import { t } from '@/lib/i18n/interpolate'
import { localeHref, type Locale } from '@/lib/i18n/config'

export type DailyMessages = {
  perfect: string
  close: string
  miss: string
  couldNotSubmit: string
  checking: string
  lockIn: string
  shareResult: string
  copied: string
  yourGuess: string
  point: string
  points: string
  dayStreak: string
  seeFullMatch: string
  signIn: string
  signInSuffix: string
  howOthersDid: string
  distributionExact: string
  distributionClose: string
  distributionMiss: string
  noPlaysYet: string
  beatTheModel: string
}

export type DailyDistribution = { total: number; exact: number; close: number; miss: number }

export type DailyClientMatch = {
  id: string
  home: string
  away: string
  homeLogo: string | null
  awayLogo: string | null
  competition: string | null
  seasonYear: string | null
  kickoffAt: string
  venue: string | null
}

export type DailyPlayed = {
  homeGuess: number
  awayGuess: number
  homeScore: number
  awayScore: number
  points: number
  streak: number
}

function Crest({ url, name }: { url: string | null; name: string }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" style={{ width: 56, height: 56, objectFit: 'contain' }} />
  }
  return (
    <span style={{
      width: 56, height: 56, borderRadius: '50%', background: '#2a2a2a',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      fontSize: '22px', color: '#8a8278', fontWeight: 700,
    }}>{name[0]?.toUpperCase()}</span>
  )
}

function resultLine(points: number, m: DailyMessages): string {
  if (points === 2) return m.perfect
  if (points === 1) return m.close
  return m.miss
}

export default function DailyGame({
  match,
  played,
  distribution: initialDistribution,
  isLoggedIn,
  locale,
  messages: m,
}: {
  match: DailyClientMatch
  played: DailyPlayed | null
  distribution: DailyDistribution | null
  isLoggedIn: boolean
  locale: Locale
  messages: DailyMessages
}) {
  const [home, setHome] = useState('')
  const [away, setAway] = useState('')
  const [result, setResult] = useState<DailyPlayed | null>(played)
  const [distribution, setDistribution] = useState<DailyDistribution | null>(initialDistribution)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shared, setShared] = useState(false)

  async function share() {
    if (!result) return
    const day = new Date().toISOString().slice(0, 10)
    const text = buildShareText(day, result.points, result.streak, `${location.origin}${localeHref(locale, '/daily')}`)
    track('share_clicked', { surface: 'daily' })
    // navigator.share on devices that have it (mobile), clipboard elsewhere
    try {
      if (navigator.share) {
        await navigator.share({ text })
        return
      }
    } catch {
      // user cancelled the share sheet — fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(text)
      setShared(true)
      setTimeout(() => setShared(false), 2000)
    } catch { /* clipboard unavailable */ }
  }

  async function submit() {
    if (submitting || home === '' || away === '') return
    setSubmitting(true)
    setError(null)
    const res = await fetch('/api/daily-play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ home_guess: Number(home), away_guess: Number(away) }),
    })
    const json = await res.json()
    if (!res.ok) {
      setError(json.error ?? m.couldNotSubmit)
    } else {
      track('daily_played', { points: json.points, streak: json.streak })
      setResult({
        homeGuess: Number(home),
        awayGuess: Number(away),
        homeScore: json.home_score,
        awayScore: json.away_score,
        points: json.points,
        streak: json.streak,
      })
      setDistribution(json.distribution ?? null)
    }
    setSubmitting(false)
  }

  const kickoff = new Date(match.kickoffAt)

  return (
    <div style={{
      background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '8px',
      padding: '28px', textAlign: 'center',
    }}>
      <div style={{ fontSize: '11px', color: '#8a8278', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>
        {match.competition ?? 'Football'}{match.seasonYear ? ` · ${match.seasonYear}` : ''}
      </div>
      <div style={{ fontSize: '12px', color: '#525050', marginBottom: '22px' }}>
        {kickoff.toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
        {match.venue ? ` · ${match.venue}` : ''}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '22px', marginBottom: '24px' }}>
        <div style={{ flex: 1, maxWidth: '180px', textAlign: 'center' }}>
          <Crest url={match.homeLogo} name={match.home} />
          <div style={{ fontFamily: 'Georgia, serif', fontSize: '17px', fontWeight: 700, color: '#eee8dc', marginTop: '8px' }}>
            {match.home}
          </div>
        </div>

        {result ? (
          <div style={{ fontFamily: 'Georgia, serif', fontSize: '40px', fontWeight: 700, color: '#eee8dc' }}>
            {result.homeScore} – {result.awayScore}
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <input
              type="number" min={0} max={20} value={home} placeholder="-"
              onChange={e => setHome(e.target.value)}
              disabled={!isLoggedIn}
              style={{
                width: '54px', background: '#161616', border: '1px solid #3a3a3a',
                borderRadius: '6px', padding: '12px 0', fontSize: '22px', fontWeight: 700,
                color: '#ddd8cc', textAlign: 'center', outline: 'none',
              }}
            />
            <span style={{ color: '#525050', fontSize: '20px' }}>:</span>
            <input
              type="number" min={0} max={20} value={away} placeholder="-"
              onChange={e => setAway(e.target.value)}
              disabled={!isLoggedIn}
              style={{
                width: '54px', background: '#161616', border: '1px solid #3a3a3a',
                borderRadius: '6px', padding: '12px 0', fontSize: '22px', fontWeight: 700,
                color: '#ddd8cc', textAlign: 'center', outline: 'none',
              }}
            />
          </div>
        )}

        <div style={{ flex: 1, maxWidth: '180px', textAlign: 'center' }}>
          <Crest url={match.awayLogo} name={match.away} />
          <div style={{ fontFamily: 'Georgia, serif', fontSize: '17px', fontWeight: 700, color: '#eee8dc', marginTop: '8px' }}>
            {match.away}
          </div>
        </div>
      </div>

      {result ? (
        <div>
          <div style={{
            display: 'inline-block', borderRadius: '999px', padding: '6px 18px',
            fontSize: '14px', fontWeight: 700,
            background: result.points === 2 ? 'rgba(45,100,43,0.25)' : result.points === 1 ? 'rgba(200,160,64,0.18)' : 'rgba(168,52,40,0.18)',
            color: result.points === 2 ? '#6dc86b' : result.points === 1 ? '#c8a040' : '#d06858',
          }}>
            {resultLine(result.points, m)}
          </div>
          <div style={{ marginTop: '12px', fontSize: '13px', color: '#8a8278' }}>
            {m.yourGuess} {result.homeGuess} – {result.awayGuess}
            {result.points > 0 && <span> · +{result.points} {result.points === 1 ? m.point : m.points}</span>}
          </div>
          {result.streak > 0 && (
            <div style={{ marginTop: '10px', fontSize: '14px', color: '#d98c3a', fontWeight: 700 }}>
              🔥 {t(m.dayStreak, { n: result.streak })}
            </div>
          )}
          <button
            onClick={share}
            style={{
              marginTop: '16px', background: '#2a2f36', color: '#eee8dc',
              border: '1px solid #3a3a3a', borderRadius: '6px', padding: '10px 22px',
              fontSize: '14px', fontWeight: 700, cursor: 'pointer',
            }}
          >
            {shared ? m.copied : m.shareResult}
          </button>
          <div style={{ marginTop: '16px', fontSize: '13px' }}>
            <Link href={`/match/${match.id}`} style={{ color: '#c8782a', fontWeight: 600 }}>
              {m.seeFullMatch}
            </Link>
          </div>

          {distribution && (
            <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid #2e2e2e', textAlign: 'left' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#8a8278', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '10px' }}>
                {m.howOthersDid}
              </div>
              {distribution.total === 0 ? (
                <div style={{ fontSize: '13px', color: '#525050', fontStyle: 'italic' }}>{m.noPlaysYet}</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {[
                    { key: 'exact', count: distribution.exact, label: t(m.distributionExact, { n: distribution.exact }), color: '#6dc86b' },
                    { key: 'close', count: distribution.close, label: t(m.distributionClose, { n: distribution.close }), color: '#c8a040' },
                    { key: 'miss', count: distribution.miss, label: t(m.distributionMiss, { n: distribution.miss }), color: '#8a8278' },
                  ].map(row => (
                    <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ flex: 1, height: '6px', borderRadius: '3px', background: '#2a2a2a', overflow: 'hidden' }}>
                        <div style={{
                          width: `${Math.round((row.count / distribution.total) * 100)}%`,
                          height: '100%', background: row.color, borderRadius: '3px',
                        }} />
                      </div>
                      <span style={{ fontSize: '12px', color: '#8a8278', minWidth: '70px', textAlign: 'right' }}>{row.label}</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ marginTop: '16px' }}>
                <Link href="/game" style={{ fontSize: '13px', color: '#c8782a', fontWeight: 600 }}>
                  {m.beatTheModel}
                </Link>
              </div>
            </div>
          )}
        </div>
      ) : isLoggedIn ? (
        <>
          <button
            onClick={submit}
            disabled={home === '' || away === '' || submitting}
            style={{
              background: '#c8782a', color: '#1a1a1a', border: 'none', borderRadius: '4px',
              padding: '10px 32px', fontSize: '14px', fontWeight: 700,
              cursor: home !== '' && away !== '' && !submitting ? 'pointer' : 'not-allowed',
              opacity: home !== '' && away !== '' && !submitting ? 1 : 0.4,
            }}
          >
            {submitting ? m.checking : m.lockIn}
          </button>
          {error && <div style={{ marginTop: '10px', fontSize: '13px', color: '#d06858' }}>{error}</div>}
        </>
      ) : (
        <div style={{ fontSize: '13px', color: '#8a8278' }}>
          <Link href="/login?next=/daily" style={{ color: '#c8782a', fontWeight: 600 }}>{m.signIn}</Link>
          {m.signInSuffix}
        </div>
      )}
    </div>
  )
}
