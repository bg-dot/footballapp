import Link from 'next/link'

// Every card links to the real feature it describes.
const features = [
  {
    title: "Log every match you watch",
    description: "Rate matches out of five stars, mark them as watched and build a diary of your football life. Your profile becomes your football identity.",
    icon: "📊",
    href: "/matches",
    cta: "Browse matches",
  },
  {
    title: "Beat the Model",
    description: "Call the exact score before kickoff and earn points for every correct pick. Rankings reset weekly, and our AI predictor plays in the same table. Most people can't beat it. Can you?",
    icon: "🎯",
    href: "/game",
    cta: "Make your picks",
  },
  {
    title: "AI match predictions",
    description: "A model trained on thousands of results gives win probabilities and the most likely score for upcoming fixtures. It learns again every week as new results come in.",
    icon: "🤖",
    href: "/matches?status=scheduled",
    cta: "See predictions",
  },
  {
    title: "Follow fans, not just teams",
    description: "Your activity feed shows what the people you follow are watching, rating and saying. The Discover tab surfaces the best reviews from the rest of the community.",
    icon: "👥",
    href: "/feed",
    cta: "Open your feed",
  },
  {
    title: "Write reviews, spark debates",
    description: "Drop your take on any match. Like the sharpest comments, reply to the wrong ones. Every great game deserves an argument.",
    icon: "✍️",
    href: "/feed?tab=discover",
    cta: "Read popular reviews",
  },
  {
    title: "Build lists for everything",
    description: "Greatest finals, most dramatic comebacks, matches that broke your heart. Curate lists around any theme and share them with the world.",
    icon: "📝",
    href: "/lists",
    cta: "Explore lists",
  },
]

export default function FeaturesSection() {
  return (
    <section id="features" className="w-full section-gap" style={{ background: '#161616' }}>
      <div className="page-content">
        <h2 className="text-xl font-bold text-center" style={{ fontFamily: 'Georgia, serif', marginBottom: '16px', color: '#eee8dc' }}>
          Everything a football fan needs
        </h2>
        <p className="text-center" style={{ maxWidth: '700px', margin: '0 auto 4rem', color: '#8a8278' }}>
          90+ Archive is where football fans rate, review, predict and argue about the matches that matter to them.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
          {features.map((feature) => (
            <Link
              key={feature.title}
              href={feature.href}
              style={{
                display: 'block',
                background: '#1e1e1e',
                border: '1px solid #2e2e2e',
                borderRadius: '6px',
                padding: '22px',
                textDecoration: 'none',
                transition: 'border-color 0.15s',
              }}
            >
              <div className="text-4xl" style={{ marginBottom: '14px' }}>{feature.icon}</div>
              <h3 className="text-base font-semibold" style={{ color: '#eee8dc', marginBottom: '8px' }}>
                {feature.title}
              </h3>
              <p className="text-sm leading-relaxed" style={{ color: '#8a8278', marginBottom: '14px' }}>
                {feature.description}
              </p>
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#c8782a' }}>
                {feature.cta} →
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
