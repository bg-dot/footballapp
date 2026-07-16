import { formatCompact } from '@/lib/format'
import type { MatchStats } from '@/lib/match-stats'

// Letterboxd-style engagement overlay for poster images: eye/watch count,
// heart/like count, star average. Rendered inside a `position: relative`
// photo container; visibility is handled by the .poster-stats CSS in
// globals.css (hover-reveal on pointer devices, always-on for touch).
// Callers should skip rendering it for zero-activity matches — an empty
// "0 · 0" scrim reads as dead, worse than nothing.
export default function PosterStatsOverlay({ stats }: { stats: MatchStats }) {
  return (
    <div className="poster-stats">
      <span className="poster-stat">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6fbf73" strokeWidth="2.2" aria-hidden="true">
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        {formatCompact(stats.watchers)}
      </span>
      <span className="poster-stat">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="#d98c3a" aria-hidden="true">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
        {formatCompact(stats.likes)}
      </span>
      {stats.avgRating !== null && (
        <span className="poster-stat">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="#c8a040" aria-hidden="true">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
          {(stats.avgRating / 2).toFixed(1)}
        </span>
      )}
    </div>
  )
}
