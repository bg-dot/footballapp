import { createSupabaseServerClient } from '@/lib/supabase-server'
import { getDailyMatch, todayUTC, computeDailyStreak } from '@/lib/daily'
import DailyGame, { DailyPlayed } from './DailyGame'

export const dynamic = 'force-dynamic'

export default async function DailyPage() {
  const day = todayUTC()
  const match = await getDailyMatch(day)

  const authClient = await createSupabaseServerClient()
  const { data: { session } } = await authClient.auth.getSession()

  let played: DailyPlayed | null = null
  if (session && match) {
    const { data: play } = await authClient
      .from('user_daily_plays')
      .select('home_guess, away_guess, points')
      .eq('user_id', session.user.id)
      .eq('day', day)
      .maybeSingle()
    if (play) {
      const { data: plays } = await authClient
        .from('user_daily_plays')
        .select('day')
        .eq('user_id', session.user.id)
        .order('day', { ascending: false })
        .limit(60)
      played = {
        homeGuess: play.home_guess,
        awayGuess: play.away_guess,
        homeScore: match.home_score,
        awayScore: match.away_score,
        points: play.points,
        streak: computeDailyStreak((plays ?? []).map(p => p.day), day),
      }
    }
  }

  return (
    <div className="container" style={{ padding: '48px 20px', maxWidth: '640px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '8px' }}>
        Daily score
      </h1>
      <p style={{ fontSize: '14px', color: '#8a8278', marginBottom: '28px' }}>
        One match from the archive, every day, same for everyone.
        How did it finish? Exact score is 2 points, right result is 1. Keep the streak alive.
      </p>

      {match ? (
        <DailyGame
          match={{
            id: match.id,
            home: match.home,
            away: match.away,
            homeLogo: match.homeLogo,
            awayLogo: match.awayLogo,
            competition: match.competition,
            seasonYear: match.seasonYear,
            kickoffAt: match.kickoff_at,
            venue: match.venue,
          }}
          played={played}
          isLoggedIn={!!session}
        />
      ) : (
        <div style={{
          background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
          padding: '24px', textAlign: 'center', color: '#8a8278', fontSize: '14px',
        }}>
          No archive matches available yet. Check back soon.
        </div>
      )}
    </div>
  )
}
