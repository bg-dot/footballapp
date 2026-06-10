import { NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { rateLimit, tooManyRequests } from '@/lib/rate-limit'
import { getDailyMatch, todayUTC, dailyPoints, computeDailyStreak } from '@/lib/daily'

// Submit today's daily-game guess. One play per UTC day (DB unique constraint).
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!rateLimit(`daily:${session.user.id}`, 10, 60_000)) {
    return tooManyRequests()
  }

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
    return NextResponse.json(
      { error: dup ? 'You already played today. Come back tomorrow!' : error.message },
      { status: dup ? 409 : 500 }
    )
  }

  const { data: plays } = await supabase
    .from('user_daily_plays')
    .select('day')
    .eq('user_id', session.user.id)
    .order('day', { ascending: false })
    .limit(60)
  const streak = computeDailyStreak((plays ?? []).map(p => p.day), day)

  return NextResponse.json({
    points,
    home_score: match.home_score,
    away_score: match.away_score,
    streak,
  })
}
