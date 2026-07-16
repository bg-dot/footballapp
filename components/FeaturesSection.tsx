import LocaleLink from './LocaleLink'

export type FeaturesMessages = {
  heading: string
  sub: string
  cards: { title: string; description: string }[]
}

// Icons/links are fixed; titles/descriptions come from the dictionary,
// zipped by index (the `satisfies Dictionary` check keeps both locales at
// six cards).
const CARD_META = [
  { icon: '📊', href: '/matches' },
  { icon: '🎯', href: '/game' },
  { icon: '🤖', href: '/matches?status=scheduled' },
  { icon: '👥', href: '/feed' },
  { icon: '✍️', href: '/feed?tab=discover' },
  { icon: '📝', href: '/lists' },
]

export default function FeaturesSection({ t }: { t: FeaturesMessages }) {
  return (
    <section id="features" className="w-full section-gap" style={{ background: '#161616' }}>
      <div className="page-content">
        <h2 className="text-xl font-bold text-center" style={{ fontFamily: 'Georgia, serif', marginBottom: '16px', color: '#eee8dc' }}>
          {t.heading}
        </h2>
        <p className="text-center" style={{ maxWidth: '700px', margin: '0 auto 1.5rem', color: '#8a8278' }}>
          {t.sub}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {t.cards.map((card, i) => (
            <LocaleLink
              key={card.title}
              href={CARD_META[i]?.href ?? '/'}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                background: '#1e1e1e',
                border: '1px solid #2e2e2e',
                borderRadius: '6px',
                padding: '14px 16px',
                textDecoration: 'none',
                transition: 'border-color 0.15s',
              }}
            >
              <div className="text-xl" style={{ flexShrink: 0, lineHeight: 1, marginTop: '2px' }}>{CARD_META[i]?.icon}</div>
              <div style={{ minWidth: 0 }}>
                <h3 className="text-sm font-semibold" style={{ color: '#eee8dc', marginBottom: '3px' }}>
                  {card.title}
                </h3>
                <p style={{ fontSize: '12px', lineHeight: 1.5, color: '#8a8278' }}>
                  {card.description}
                </p>
              </div>
            </LocaleLink>
          ))}
        </div>
      </div>
    </section>
  )
}
