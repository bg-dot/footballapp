import Link from '@/components/LocaleLink'

type EmptyStateProps = {
  title: string
  body: string
  actionHref?: string
  actionLabel?: string
}

export default function EmptyState({
  title,
  body,
  actionHref,
  actionLabel,
}: EmptyStateProps) {
  return (
    <section className="empty-state" aria-labelledby="empty-state-title">
      <div className="empty-state-icon" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z" stroke="currentColor" strokeWidth="1.7" />
          <path d="M8.5 9h7M8.5 12.5h5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      </div>
      <h2 id="empty-state-title">{title}</h2>
      <p>{body}</p>
      {actionHref && actionLabel ? (
        <Link className="empty-state-action" href={actionHref}>
          {actionLabel} <span aria-hidden="true">→</span>
        </Link>
      ) : null}
    </section>
  )
}
