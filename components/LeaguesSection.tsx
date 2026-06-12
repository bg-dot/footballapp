import Link from 'next/link'

// Compact tile strip — one square per league, scrolls horizontally on
// narrow screens so adding leagues never reflows the section.
const leagues = [
  { name: "UEFA Champions League", abbr: "UCL", slug: "champions-league", logo: "/logos/champions-league.png", bgColor: "linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)" },
  { name: "UEFA Europa League",    abbr: "UEL", slug: "europa-league",    logo: "/logos/europa-league.png",    bgColor: "linear-gradient(135deg, #1f4d2a 0%, #2e6b3a 100%)" },
  { name: "UEFA Conference League",abbr: "UECL",slug: "conference-league",logo: "/logos/conference-league.png",bgColor: "linear-gradient(135deg, #006633 0%, #00994d 100%)" },
  { name: "Premier League",        abbr: "PL",  slug: "premier-league",   logo: "/logos/premier-league.png",   bgColor: "linear-gradient(135deg, #2e0a3e 0%, #38003c 100%)" },
  { name: "La Liga",               abbr: "LL",  slug: "la-liga",          logo: "/logos/la-liga.png",          bgColor: "linear-gradient(135deg, #f47c20 0%, #ff9633 100%)" },
  { name: "Serie A",               abbr: "SA",  slug: "serie-a",          logo: "/logos/serie-a.png",          bgColor: "linear-gradient(135deg, #024494 0%, #0066cc 100%)" },
  { name: "Ligue 1",               abbr: "L1",  slug: "ligue-1",          logo: "/logos/ligue-1.png",          bgColor: "linear-gradient(135deg, #2a2d10 0%, #4a521a 100%)" },
  { name: "Bundesliga",            abbr: "BL",  slug: "bundesliga",       logo: "/logos/bundesliga.png",       bgColor: "linear-gradient(135deg, #d20515 0%, #ff0a1a 100%)" },
  { name: "Süper Lig",             abbr: "SL",  slug: "super-lig",        logo: "/logos/super-lig.png",        bgColor: "linear-gradient(135deg, #8a0e18 0%, #c41420 100%)" },
  { name: "Eredivisie",            abbr: "ERE", slug: "eredivisie",       logo: "/logos/eredivisie.png",       bgColor: "linear-gradient(135deg, #ff6600 0%, #ff8533 100%)" },
  { name: "Primeira Liga",         abbr: "PPL", slug: "liga-portugal",    logo: "/logos/liga-portugal.jpg",    bgColor: "linear-gradient(135deg, #00913c 0%, #00b34a 100%)" },
  { name: "FIFA World Cup",        abbr: "WC",  slug: "world-cup",        logo: "/logos/world-cup.png",        bgColor: "linear-gradient(135deg, #101014 0%, #1d1d22 100%)" },
]

export default function LeaguesSection() {
  return (
    <section className="w-full bg-[#14181c]" style={{ padding: '40px 0 48px' }}>
      <div className="page-content">
        <div className="section-header" style={{ borderBottom: 'none', marginBottom: '18px', paddingBottom: 0 }}>
          <h2 style={{
            fontSize: '14px',
            fontWeight: 700,
            color: '#9ab',
            textTransform: 'uppercase',
            letterSpacing: '0.12em',
          }}>
            Browse by League
          </h2>
          <Link href="/leagues" style={{ fontSize: '13px', color: '#4caf50' }}>
            See all →
          </Link>
        </div>
        <div style={{ display: 'flex', gap: '14px', overflowX: 'auto', paddingBottom: '6px' }}>
          {leagues.map((league) => (
            <Link
              key={league.abbr}
              href={`/matches?competition=${league.slug}`}
              title={league.name}
              className="rounded-xl flex items-center justify-center transition-transform hover:scale-105 overflow-hidden"
              style={{ background: league.bgColor, width: '110px', height: '110px', padding: '16px', flexShrink: 0 }}
            >
              {league.abbr === 'UEL' || league.abbr === 'PPL' ? (
                // These logos need a light backdrop — white inner card,
                // like the colored tiles around it
                <span className="w-full h-full flex items-center justify-center rounded-md" style={{ background: '#ffffff', padding: '8px' }}>
                  <img src={league.logo} alt={league.name} className="w-full h-full object-contain" />
                </span>
              ) : (
                <img src={league.logo} alt={league.name} className="w-full h-full object-contain drop-shadow-lg" />
              )}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
