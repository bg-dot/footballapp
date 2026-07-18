import Link from '@/components/LocaleLink'
import { matchBlurb, type BlurbMatch, type BlurbPrediction } from '@/lib/match-blurb'
import { toPercents } from '@/lib/percent'
import type { Locale } from '@/lib/i18n/config'
import SplitBar from './SplitBar'
import PosterRating from './PosterRating'

// Shared 3-column match row (home | score/status | away), used by the
// /matches list and the homepage's Recent Matches strip — previously two
// near-identical hand-rolled copies of this markup.

export type MatchRowData = BlurbMatch & {
  kickoff_at: string
  season: { competition: { name: string; slug?: string } | null } | null
  prediction?: BlurbPrediction[] | null
}

function formatDate(iso: string, locale: Locale) {
  return new Date(iso).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
}

export default function MatchRow({
  match,
  locale = 'en',
  showDate = false,
  showBlurb = false,
  rating,
}: {
  match: MatchRowData
  locale?: Locale
  showDate?: boolean
  showBlurb?: boolean
  rating?: { isLoggedIn: boolean; value: number | null }
}) {
  const prediction = match.prediction?.[0] ?? null

  return (
    <Link href={`/match/${match.id}`} style={{ display: 'block', textDecoration: 'none' }}>
      <div className="match-row">
        <div style={{ textAlign: 'right', fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
          {match.home_team?.name ?? '—'}
        </div>

        <div style={{ textAlign: 'center' }}>
          {match.status === 'live' ? (
            <>
              <div className="font-display" style={{ fontSize: '15px', fontWeight: 700, color: '#eee8dc', letterSpacing: '0.04em' }}>
                {match.home_score} – {match.away_score}
              </div>
              <div style={{ fontSize: '10px', marginTop: '1px' }}>
                <span className="live-dot" />
                <span style={{ color: 'var(--red)', fontWeight: 600 }}>{locale === 'tr' ? 'CANLI' : 'LIVE'}</span>
              </div>
            </>
          ) : match.status === 'finished' ? (
            <>
              <div className="font-display" style={{ fontSize: '15px', fontWeight: 700, color: '#eee8dc', letterSpacing: '0.04em' }}>
                {match.home_score} – {match.away_score}
              </div>
              <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                {match.season?.competition?.name ?? ''}
              </div>
            </>
          ) : (
            <>
              <div className="font-display" style={{ fontSize: '13px', color: 'var(--text2)' }}>
                {locale === 'tr' ? '–' : 'vs'}
              </div>
              <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
                {match.season?.competition?.name ?? ''}
              </div>
              {prediction && (
                <div style={{ marginTop: '5px' }}>
                  {(() => {
                    const [h, d, a] = toPercents(prediction.home_win_prob, prediction.draw_prob, prediction.away_win_prob)
                    return (
                      <>
                        <SplitBar height={3} gap={1} segments={[
                          { value: h, color: 'var(--orange)', opacity: 0.85 },
                          { value: d, color: '#555', opacity: 0.85 },
                          { value: a, color: '#4a7abf', opacity: 0.85 },
                        ]} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: 'var(--text3)', marginTop: '2px', letterSpacing: '0.02em' }}>
                          <span style={{ color: 'var(--orange)' }}>{h}%</span>
                          <span>{d}%</span>
                          <span style={{ color: '#4a7abf' }}>{a}%</span>
                        </div>
                      </>
                    )
                  })()}
                </div>
              )}
            </>
          )}
        </div>

        <div>
          <div style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 500 }}>
            {match.away_team?.name ?? '—'}
          </div>
          {showDate && (
            <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '1px' }}>
              {formatDate(match.kickoff_at, locale)}
            </div>
          )}
        </div>
      </div>

      {showBlurb && (
        <div style={{
          textAlign: 'center',
          fontSize: '11px',
          fontStyle: 'italic',
          color: 'var(--text3)',
          marginTop: '4px',
          paddingBottom: '2px',
        }}>
          {matchBlurb(match, prediction, null, locale)}
        </div>
      )}

      {rating?.isLoggedIn && (
        <PosterRating matchId={match.id} initialRating={rating.value} />
      )}
    </Link>
  )
}
