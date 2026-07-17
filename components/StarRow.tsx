// The one shared star renderer (0-5 filled stars, greyed remainder).
// Callers convert from the DB's 1-10 rating scale first (Math.round(r / 2)).
// Pure presentational — safe in both server and client components.
export default function StarRow({ stars, size = 11 }: { stars: number; size?: number }) {
  const filled = Math.max(0, Math.min(5, stars))
  return (
    <span style={{ fontSize: `${size}px`, color: '#c8a040', letterSpacing: '1px' }}>
      {'★'.repeat(filled)}
      <span style={{ color: '#3a3a3a' }}>{'★'.repeat(5 - filled)}</span>
    </span>
  )
}
