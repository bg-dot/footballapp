const features = [
  {
    title: "Log every match you watch",
    description: "Never lose track of a game again. Rate matches, add them to your diary, and build a personal record of your football journey.",
    icon: "📊"
  },
  {
    title: "Show off your taste",
    description: "Your profile is your football identity. Pin favourite matches, showcase your ratings, and let the community know what you're all about.",
    icon: "⭐"
  },
  {
    title: "Write reviews, spark debates",
    description: "Drop your take on any match. Agree, disagree, or build on what others are saying. Every great game deserves a conversation.",
    icon: "✍️"
  },
  {
    title: "Build lists for everything",
    description: "Best El Clásicos, greatest finals, most dramatic comebacks; curate lists around any theme and share them with the world.",
    icon: "📝"
  },
  {
    title: "See what your friends are watching",
    description: "Follow friends and fellow fans to stay up with the matches they're rating and the reviews they're writing. Football is better together.",
    icon: "👥"
  },
  {
    title: "Discover your watching habits",
    description: "Which leagues do you watch most? How do your ratings compare? Explore your own stats and see how your football taste has evolved.",
    icon: "📈"
  }
]

export default function FeaturesSection() {
  return (
    <section className="w-full bg-[#14181c] section-gap">
      <div className="page-content">
        <h2 className="text-white text-xl font-bold text-center" style={{ fontFamily: 'Georgia, serif', marginBottom: '16px' }}>Everything a football fan needs</h2>
        <p className="text-[#9ab] text-center" style={{ maxWidth: '700px', margin: '0 auto 4rem' }}>
          90+ Archive is where football fans come together — to rate, review, debate, and share the matches that matter to them.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-14">
          {features.map((feature, index) => (
            <div key={index} className="space-y-4">
              <div className="text-4xl">{feature.icon}</div>
              <h3 className="text-white text-base font-semibold">{feature.title}</h3>
              <p className="text-[#9ab] text-sm leading-relaxed">{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
