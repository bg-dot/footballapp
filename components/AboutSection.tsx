export default function AboutSection() {
  return (
    <section className="w-full bg-[#1c2128] section-gap">
      <div className="about-content">
        <h2 className="text-white text-3xl font-bold text-center mb-10">About 90+ archive</h2>
        <div className="space-y-8 text-[#9ab]">
          <p className="text leading-relaxed">
            90+ archive is a social platform for football fans to share their love of the beautiful game.
            Whether you're a casual viewer or a die-hard supporter, 90+ archive helps you remember,
            discover, and share the matches that matter most to you.
          </p>
          <p className="text leading-relaxed">
            Inspired by Letterboxd's approach to film, we've created a space where football fans can
            catalog their viewing history, write reviews, create lists, and connect with others who
            share their passion. From the UEFA Champions League to your local league, every match
            counts.
          </p>
          <p className="text leading-relaxed">
            Track matches across 12 major leagues and tournaments: UEFA Champions League,
            UEFA Europa League, UEFA Conference League, Premier League, La Liga, Serie A,
            Ligue 1, Bundesliga, Süper Lig, Eredivisie, Primeira Liga, and the FIFA World Cup.
          </p>
          <div className="flex justify-center gap-10 mt-18">
            <button className="bg-[#00c030] text-white px-6 py-3 rounded hover:bg-[#00e054] transition-colors">
              Join Now
            </button>
            <button className="border border-[#9ab] text-[#9ab] px-6 py-3 rounded hover:border-white hover:text-white transition-colors">
              Learn More
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
