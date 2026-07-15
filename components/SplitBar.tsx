// Shared horizontal "proportional split" bar — a row of flex segments sized
// by relative value. Covers both the 2-way stat bars (MatchStats) and the
// 3-way prediction bar (home/draw/away), which were previously three
// hand-rolled copies of the same shape.
export default function SplitBar({
  segments,
  height = 4,
  gap = 2,
  radius = 2,
}: {
  segments: { value: number; color: string; opacity?: number }[]
  height?: number
  gap?: number
  radius?: number
}) {
  return (
    <div style={{ display: 'flex', height, borderRadius: radius, overflow: 'hidden', gap }}>
      {segments.map((s, i) => (
        <div key={i} style={{ flex: s.value || 0.0001, background: s.color, opacity: s.opacity }} />
      ))}
    </div>
  )
}
