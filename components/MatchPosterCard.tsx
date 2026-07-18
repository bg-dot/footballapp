import Image from 'next/image'
import Link from '@/components/LocaleLink'
import { getHeroPhoto } from '@/lib/hero-photo'
import PosterRating from './PosterRating'
import PosterStatsOverlay from './PosterStatsOverlay'
import type { MatchRowData } from './MatchRow'
import type { MatchStats } from '@/lib/match-stats'
import type { Locale } from '@/lib/i18n/config'

// Grid-mode counterpart to MatchRow — a photo-forward "poster" card, the
// literal Letterboxd-grid translation. Reuses the same stadium-photo lookup
// as the match page hero (lib/hero-photo.ts) so no extra data is needed.
// When `stats` is passed, a Letterboxd-style engagement overlay (eye/watch
// count, heart/like count, star avg) appears over the photo on hover —
// social proof before the click. Zero-activity matches show no overlay
// (an empty "0 · 0" scrim reads as dead, worse than nothing).
export default function MatchPosterCard({
  match,
  rating,
  stats,
  locale = 'en',
}: {
  match: MatchRowData
  rating?: { isLoggedIn: boolean; value: number | null }
  stats?: MatchStats
  locale?: Locale
}) {
  const photo = getHeroPhoto(match)
  const played = match.status === 'finished' || match.status === 'live'
  const hasActivity = !!stats && (stats.watchers > 0 || stats.likes > 0)

  return (
    <Link href={`/match/${match.id}`} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
      <div className="featured-card">
        <div style={{ position: 'relative', height: '150px', overflow: 'hidden' }}>
          <Image
            src={photo}
            alt=""
            fill
            sizes="(max-width: 700px) 50vw, (max-width: 1100px) 33vw, 20vw"
            style={{ objectFit: 'cover' }}
          />
          <div style={{
            position: 'absolute', inset: 0,
            background: 'linear-gradient(to bottom, rgba(0,0,0,0.05) 40%, #181c1c 100%)',
          }} />
          {match.status === 'live' && (
            <span className="tag-red" style={{ position: 'absolute', top: '8px', left: '8px' }}>
              <span className="live-dot" />
              {locale === 'tr' ? 'CANLI' : 'LIVE'}
            </span>
          )}
          {hasActivity && <PosterStatsOverlay stats={stats} />}
        </div>
        <div style={{ padding: '12px 14px 14px' }}>
          <div style={{
            fontSize: '10px', fontWeight: 700,
            letterSpacing: '0.06em', textTransform: 'uppercase',
            color: '#4fbfbf', marginBottom: '6px',
          }}>
            {match.season?.competition?.name ?? ''}
          </div>
          <div className="font-display" style={{
            fontSize: '14px', fontWeight: 700, color: '#eee8dc',
            lineHeight: 1.3, marginBottom: '6px',
          }}>
            {match.home_team?.name ?? '—'} {locale === 'tr' ? '–' : 'vs'} {match.away_team?.name ?? '—'}
          </div>
          {played ? (
            <div className="font-display" style={{ fontSize: '15px', fontWeight: 700, color: '#eee8dc' }}>
              {match.home_score} – {match.away_score}
            </div>
          ) : (
            <div style={{ fontSize: '12px', color: 'var(--text2)' }}>
              {new Date(match.kickoff_at).toLocaleDateString(locale === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short' })}
            </div>
          )}
          {rating?.isLoggedIn && (
            <PosterRating matchId={match.id} initialRating={rating.value} />
          )}
        </div>
      </div>
    </Link>
  )
}
