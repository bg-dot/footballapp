// Loading placeholder for the homepage's Suspense-streamed sections, so a
// slow section shows a shaped shimmer instead of a jarring blank gap.
export default function SectionSkeleton({
  height = 200,
  padding = '48px 0',
}: {
  height?: number
  padding?: string
}) {
  return (
    <div style={{ padding }}>
      <div className="container">
        <div
          className="skeleton-shimmer"
          style={{ height, borderRadius: '8px' }}
          aria-hidden="true"
        />
      </div>
    </div>
  )
}
