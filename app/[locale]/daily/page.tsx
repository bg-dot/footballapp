import { createSupabaseServerClient } from '@/lib/supabase-server'
import { getDailyMatch, todayUTC, computeDailyStreak, getDailyDistribution, type DailyDistribution } from '@/lib/daily'
import { hasLocale, defaultLocale } from '@/lib/i18n/config'
import { getDictionary } from '@/lib/i18n/dictionaries'
import { t } from '@/lib/i18n/interpolate'
import DailyGame, { DailyPlayed } from './DailyGame'
import TrackOnMount from '@/components/TrackOnMount'

export const dynamic = 'force-dynamic'

export default async function DailyPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = hasLocale(rawLocale) ? rawLocale : defaultLocale
  const dict = await getDictionary(locale)
  const day = todayUTC()
  const match = await getDailyMatch(day)

  const authClient = await createSupabaseServerClient()
  const { data: { user } } = await authClient.auth.getUser()

  let played: DailyPlayed | null = null
  // Streak the user is defending today (yesterday's streak, before playing) —
  // shown as a "play today to keep it" nudge.
  let streakAtRisk = 0
  let distribution: DailyDistribution | null = null
  if (user && match) {
    const [{ data: play }, { data: plays }] = await Promise.all([
      authClient
        .from('user_daily_plays')
        .select('home_guess, away_guess, points')
        .eq('user_id', user.id)
        .eq('day', day)
        .maybeSingle(),
      authClient
        .from('user_daily_plays')
        .select('day')
        .eq('user_id', user.id)
        .order('day', { ascending: false })
        .limit(60),
    ])
    const days = (plays ?? []).map(p => p.day)
    if (play) {
      played = {
        homeGuess: play.home_guess,
        awayGuess: play.away_guess,
        homeScore: match.home_score,
        awayScore: match.away_score,
        points: play.points,
        streak: computeDailyStreak(days, day),
      }
      // "How others did today" only means anything once you've played
      // yourself — matches the reveal-after-guess UX everywhere else here.
      distribution = await getDailyDistribution(day)
    } else {
      streakAtRisk = computeDailyStreak(days, day)
    }
  }

  return (
    <div className="container" style={{ padding: '48px 20px', maxWidth: '640px' }}>
      <TrackOnMount event="daily_game_viewed" />
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '8px' }}>
        {dict.daily.title}
      </h1>
      <p style={{ fontSize: '14px', color: '#8a8278', marginBottom: '28px' }}>
        {dict.daily.intro}
      </p>

      {streakAtRisk > 0 && (
        <div style={{
          background: 'rgba(217,140,58,0.12)', border: '1px solid rgba(217,140,58,0.35)',
          borderRadius: '6px', padding: '10px 16px', marginBottom: '20px',
          fontSize: '13px', fontWeight: 700, color: '#d98c3a',
        }}>
          {t(dict.daily.streakBanner, { n: streakAtRisk })}
        </div>
      )}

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
          distribution={distribution}
          isLoggedIn={!!user}
          locale={locale}
          messages={dict.daily}
        />
      ) : (
        <div style={{
          background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
          padding: '24px', textAlign: 'center', color: '#8a8278', fontSize: '14px',
        }}>
          {dict.daily.noMatch}
        </div>
      )}
    </div>
  )
}
