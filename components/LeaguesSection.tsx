import Image from 'next/image'
import Link from 'next/link'

// Compact tile strip — one square per league, scrolls horizontally on
// narrow screens so adding leagues never reflows the section.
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
  { name: "EFL Championship",      abbr: "EFL", slug: "championship",     logo: "/logos/EFL_Championship.png", bgColor: "#ffffff" },
  { name: "Belgian Pro League",    abbr: "BPL", slug: "belgium-pro-league", logo: "/logos/belgianleague.png",  bgColor: "#14092d" },
  { name: "Brasileirão",           abbr: "BRA", slug: "brasileirao",      logo: "/logos/brezilyalog.svg",      bgColor: "#ffffff" },
  { name: "Saudi Pro League",      abbr: "SPL", slug: "saudi-pro-league", logo: "/logos/saudilog.webp",        bgColor: "#ffffff" },
  { name: "FIFA World Cup",        abbr: "WC",  slug: "world-cup",        logo: "/logos/world-cup.png",        bgColor: "linear-gradient(135deg, #326295 0%, #4682b4 100%)" },
]

type LeaguesSectionProps = {
  locale: 'en' | 'tr'
  title: string
  seeAll: string
}

export default function LeaguesSection({ locale, title, seeAll }: LeaguesSectionProps) {
  const localePrefix = locale === 'tr' ? '/tr' : ''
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
            {title}
          </h2>
          <Link href={`${localePrefix}/leagues`} style={{ fontSize: '13px', color: '#4caf50' }}>
            {seeAll} →
          </Link>
        </div>
        <div style={{ display: 'flex', gap: '14px', overflowX: 'auto', paddingBottom: '6px' }}>
          {leagues.map((league) => (
            <Link
              key={league.abbr}
              href={`${localePrefix}/matches?competition=${league.slug}`}
              title={league.name}
              className="rounded-xl flex items-center justify-center transition-transform hover:scale-105 overflow-hidden"
              style={{ background: league.bgColor, width: '110px', height: '110px', padding: '16px', flexShrink: 0 }}
            >
              <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                <Image
                  src={league.logo}
                  alt={league.name}
                  fill
                  sizes="110px"
                  className={league.bgColor === '#ffffff' ? '' : 'drop-shadow-lg'}
                  style={{ objectFit: 'contain' }}
                />
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
