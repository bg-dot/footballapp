export const metadata = { title: 'About — 90X' }

export default function AboutPage() {
  return (
    <div className="about-content" style={{ padding: '48px 2rem 80px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '16px' }}>
        About 90X
      </h1>
      <div style={{ fontSize: '15px', color: '#b6b0a4', lineHeight: 1.8, display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <p>
          90X is a football match diary. Log every match you watch, rate it out of five,
          write your take, build lists of your favourites and follow fans who watch the
          game like you do.
        </p>
        <p>
          We cover the major European leagues, UEFA competitions, the Süper Lig and the
          FIFA World Cup — with live scores, lineups, standings and a prediction game
          where you take on our model.
        </p>
        <p>
          Track Football. Share Football.
        </p>
      </div>
    </div>
  )
}
