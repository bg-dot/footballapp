import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { requireCronSecret } from '@/lib/cron-auth'
import { computeDailyStreak, todayUTC } from '@/lib/daily'
import { sendEmail } from '@/lib/email'
import { streakReminderEmail } from '@/lib/email-templates'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Evening cron (notify.yml): email users whose daily-game streak is alive
// (played yesterday) but who haven't played today. Longest streaks first, so
// the most invested users win if the daily send budget runs out.
export async function GET(req: NextRequest) {
  const guard = requireCronSecret(req)
  if (guard) return guard

  const supabase = createSupabaseAdminClient()
  const today = todayUTC()
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10)

  // Everyone with a live streak = played yesterday; drop those already done today
  const [{ data: playedYesterday }, { data: playedToday }] = await Promise.all([
    supabase.from('user_daily_plays').select('user_id').eq('day', yesterday),
    supabase.from('user_daily_plays').select('user_id').eq('day', today),
  ])
  const doneToday = new Set((playedToday ?? []).map(r => r.user_id))
  const candidates = [...new Set((playedYesterday ?? []).map(r => r.user_id))].filter(
    id => !doneToday.has(id)
  )
  if (candidates.length === 0) return NextResponse.json({ sent: 0, candidates: 0 })

  // One query for everyone's recent play history, grouped per user
  const sixtyDaysAgo = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10)
  const { data: plays } = await supabase
    .from('user_daily_plays')
    .select('user_id, day')
    .in('user_id', candidates)
    .gte('day', sixtyDaysAgo)
  const daysByUser = new Map<string, string[]>()
  for (const p of plays ?? []) {
    (daysByUser.get(p.user_id) ?? daysByUser.set(p.user_id, []).get(p.user_id)!).push(p.day)
  }

  const ranked = candidates
    .map(id => ({ id, streak: computeDailyStreak(daysByUser.get(id) ?? [], today) }))
    .filter(c => c.streak >= 2) // a 1-day "streak" isn't worth an email
    .sort((a, b) => b.streak - a.streak)
    .slice(0, 50)

  // Emails live in auth.users — resolve via the admin API
  const emailById = new Map<string, string>()
  const { data: authUsers } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 })
  for (const u of authUsers?.users ?? []) {
    if (u.email) emailById.set(u.id, u.email)
  }

  let sent = 0
  for (const c of ranked) {
    const to = emailById.get(c.id)
    if (!to) continue
    const { subject, html } = streakReminderEmail(c.streak)
    const result = await sendEmail({ userId: c.id, to, type: 'streak_reminder', subject, html })
    if (result === 'sent') sent++
    if (result === 'skipped_budget') break
  }

  return NextResponse.json({ sent, candidates: ranked.length })
}
