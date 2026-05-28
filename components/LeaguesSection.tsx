import Link from 'next/link'

const leagues = [
  { name: "UEFA Champions League", abbr: "UCL", slug: "champions-league", logo: "/logos/champions-league.png", bgColor: "linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)" },
  { name: "UEFA Europa League",    abbr: "UEL", slug: "europa-league",    logo: "/logos/europa-league.png",    bgColor: "#ffffff" },
  { name: "UEFA Conference League",abbr: "UECL",slug: "conference-league",logo: "/logos/conference-league.png",bgColor: "linear-gradient(135deg, #006633 0%, #00994d 100%)" },
  { name: "Premier League",        abbr: "PL",  slug: "premier-league",   logo: "/logos/premier-league.png",   bgColor: "linear-gradient(135deg, #f4e04d 0%, #ffd700 100%)" },
  { name: "La Liga",               abbr: "LL",  slug: "la-liga",          logo: "/logos/la-liga.png",          bgColor: "linear-gradient(135deg, #ffccaa 0%, #ffe0cc 100%)" },
  { name: "Serie A",               abbr: "SA",  slug: "serie-a",          logo: "/logos/serie-a.png",          bgColor: "linear-gradient(135deg, #024494 0%, #0066cc 100%)" },
  { name: "Ligue 1",               abbr: "L1",  slug: "ligue-1",          logo: "/logos/ligue-1.png",          bgColor: "linear-gradient(135deg, #dae025 0%, #f0ff4d 100%)" },
  { name: "Bundesliga",            abbr: "BL",  slug: "bundesliga",       logo: "/logos/bundesliga.png",       bgColor: "linear-gradient(135deg, #d20515 0%, #ff0a1a 100%)" },
  { name: "Süper Lig",             abbr: "SL",  slug: "super-lig",        logo: "/logos/super-lig.png",        bgColor: "linear-gradient(135deg, #e30613 0%, #ff1a26 100%)" },
  { name: "Eredivisie",            abbr: "ERE", slug: "eredivisie",       logo: "/logos/eredivisie.png",       bgColor: "linear-gradient(135deg, #ff6600 0%, #ff8533 100%)" },
  { name: "Primeira Liga",         abbr: "PPL", slug: "liga-portugal",    logo: "/logos/liga-portugal.jpg",    bgColor: "#ffffff" },
  { name: "FIFA World Cup",        abbr: "WC",  slug: "world-cup",        logo: "/logos/world-cup.png",        bgColor: "linear-gradient(135deg, #326295 0%, #4682b4 100%)" },
]

export default function LeaguesSection() {
  return (
    <section className="w-full bg-[#1c2128] section-gap">
      <div className="page-content">
        <h2 className="text-white text-xl font-bold text-center" style={{ fontFamily: 'Georgia, serif', marginBottom: '36px' }}>Browse Matches by League</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {leagues.map((league) => (
            <Link
              key={league.abbr}
              href={`/matches?competition=${league.slug}`}
              className="aspect-square rounded-lg flex items-center justify-center transition-transform hover:scale-105 overflow-hidden"
              style={{ background: league.bgColor, padding: '18%' }}
            >
              <img
                src={league.logo}
                alt={league.name}
                className={`w-full h-full object-contain ${
                  league.abbr === 'UEL' || league.abbr === 'PPL' ? '' : 'drop-shadow-lg'
                }`}
              />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
