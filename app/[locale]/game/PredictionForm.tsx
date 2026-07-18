'use client'
import { useState } from 'react'
import Link from 'next/link'
import { track } from '@/lib/analytics'

export type PredictionFormMessages = {
  signIn: string
  signInSuffix: string
  couldNotSave: string
  saving: string
  savePick: string
  pickSaved: string
  noUpcomingMatches: string
  vs: string
}

export type GameMatch = {
  id: string
  kickoff_at: string
  home: string
  away: string
  homeLogo?: string | null
  awayLogo?: string | null
  competition: string | null
  competitionLogo?: string | null
  myHome: number | null
  myAway: number | null
}

function TeamLogo({ url }: { url?: string | null }) {
  if (!url) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" style={{ width: 22, height: 22, objectFit: 'contain', flexShrink: 0 }} />
}

function formatKickoff(iso: string) {
  const d = new Date(iso)
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) +
    ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function ScoreInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      type="number"
      min={0}
      max={20}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder="-"
      style={{
        width: '44px',
        background: '#161616',
        border: '1px solid #3a3a3a',
        borderRadius: '4px',
        padding: '8px 0',
        fontSize: '16px',
        fontWeight: 700,
        color: '#ddd8cc',
        textAlign: 'center',
        outline: 'none',
      }}
    />
  )
}

function MatchPick({ match, isLoggedIn, t }: { match: GameMatch; isLoggedIn: boolean; t: PredictionFormMessages }) {
  const [home, setHome] = useState(match.myHome !== null ? String(match.myHome) : '')
  const [away, setAway] = useState(match.myAway !== null ? String(match.myAway) : '')
  const [savedPick, setSavedPick] = useState<{ home: number; away: number } | null>(
    match.myHome !== null && match.myAway !== null
      ? { home: match.myHome, away: match.myAway }
      : null
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const saved = savedPick !== null &&
    home !== '' && away !== '' &&
    Number(home) === savedPick.home && Number(away) === savedPick.away
  const dirty = home !== '' && away !== '' && !saved

  async function save() {
    if (saving || home === '' || away === '') return
    setSaving(true)
    setError(null)
    const res = await fetch('/api/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        match_id: match.id,
        home_score: Number(home),
        away_score: Number(away),
      }),
    })
    if (res.ok) {
      setSavedPick({ home: Number(home), away: Number(away) })
      track('prediction_made')
    } else {
      const json = await res.json()
      setError(json.error ?? t.couldNotSave)
    }
    setSaving(false)
  }

  return (
    <div style={{
      background: '#1e1e1e',
      border: '1px solid #2e2e2e',
      borderRadius: '6px',
      padding: '14px 16px',
      marginBottom: '10px',
    }}>
      <div style={{ fontSize: '11px', color: '#525050', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '6px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {match.competitionLogo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={match.competitionLogo} alt="" style={{ width: 14, height: 14, objectFit: 'contain' }} />
          )}
          {match.competition ?? ''}
        </span>
        <span>{formatKickoff(match.kickoff_at)}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
          {match.home}
          <TeamLogo url={match.homeLogo} />
        </span>
        {isLoggedIn ? (
          <>
            <ScoreInput value={home} onChange={setHome} />
            <span style={{ color: '#525050' }}>:</span>
            <ScoreInput value={away} onChange={setAway} />
          </>
        ) : (
          <span style={{ color: '#525050', fontSize: '14px', padding: '0 10px' }}>{t.vs}</span>
        )}
        <span style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
          <TeamLogo url={match.awayLogo} />
          {match.away}
        </span>
      </div>
      {isLoggedIn && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
          {saved && !dirty ? (
            <span style={{ fontSize: '12px', color: '#6aaa68', fontWeight: 600 }}>{t.pickSaved}</span>
          ) : (
            <button
              onClick={save}
              disabled={!dirty || saving}
              style={{
                background: '#c8782a',
                color: '#1a1a1a',
                border: 'none',
                borderRadius: '4px',
                padding: '6px 18px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: dirty && !saving ? 'pointer' : 'not-allowed',
                opacity: dirty && !saving ? 1 : 0.4,
              }}
            >
              {saving ? t.saving : t.savePick}
            </button>
          )}
          {error && <span style={{ fontSize: '12px', color: '#d06858' }}>{error}</span>}
        </div>
      )}
    </div>
  )
}

export default function PredictionForm({
  matches,
  isLoggedIn,
  t,
}: {
  matches: GameMatch[]
  isLoggedIn: boolean
  t: PredictionFormMessages
}) {
  if (matches.length === 0) {
    return (
      <div style={{
        background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
        padding: '24px', textAlign: 'center', color: '#8a8278', fontSize: '14px',
      }}>
        {t.noUpcomingMatches}
      </div>
    )
  }
  return (
    <>
      {!isLoggedIn && (
        <div style={{ fontSize: '13px', color: '#8a8278', marginBottom: '14px' }}>
          <Link href="/login?next=/game" style={{ color: '#c8782a', fontWeight: 600 }}>{t.signIn}</Link>
          {t.signInSuffix}
        </div>
      )}
      {matches.map(m => <MatchPick key={m.id} match={m} isLoggedIn={isLoggedIn} t={t} />)}
    </>
  )
}
