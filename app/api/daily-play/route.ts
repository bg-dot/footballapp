import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/api-auth'
import { getDailyMatch, todayUTC, dailyPoints, computeDailyStreak, getDailyDistribution } from '@/lib/daily'

// Submit today's daily-game guess. One play per UTC day (DB unique constraint).
export async function POST(request: Request) {
  const auth = await requireUser('daily', 10, 60_000)
  if ('error' in auth) return auth.error
  const { supabase, session } = auth

  const { home_guess, away_guess } = await request.json()
  const valid = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 20
  if (!valid(home_guess) || !valid(away_guess)) {
    return NextResponse.json({ error: 'Invalid guess' }, { status: 400 })
  }

  const day = todayUTC()
  const match = await getDailyMatch(day)
  if (!match) {
    return NextResponse.json({ error: 'No daily match available' }, { status: 404 })
  }

  const points = dailyPoints(home_guess, away_guess, match.home_score, match.away_score)

  const { error } = await supabase
    .from('user_daily_plays')
    .insert({
      user_id: session.user.id,
      day,
      match_id: match.id,
      home_guess,
      away_guess,
      points,
    })

  if (error) {
    const dup = error.message.includes('duplicate') || error.code === '23505'
    if (!dup) console.error('daily play insert failed:', error.message)
    return NextResponse.json(
      { error: dup ? 'You already played today. Come back tomorrow!' : 'Could not save your guess. Please try again.' },
      { status: dup ? 409 : 500 }
    )
  }

  const [{ data: plays }, distribution] = await Promise.all([
    supabase
      .from('user_daily_plays')
      .select('day')
      .eq('user_id', session.user.id)
      .order('day', { ascending: false })
      .limit(60),
    getDailyDistribution(day),
  ])
  const streak = computeDailyStreak((plays ?? []).map(p => p.day), day)

  return NextResponse.json({
    points,
    home_score: match.home_score,
    away_score: match.away_score,
    streak,
    distribution,
  })
}
