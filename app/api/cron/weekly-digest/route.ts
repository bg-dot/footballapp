import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase-server'
import { requireCronSecret } from '@/lib/cron-auth'
import { sendEmail } from '@/lib/email'
import { weeklyDigestEmail } from '@/lib/email-templates'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

function mondayOfCurrentWeekUTC(): Date {
  const now = new Date()
  const day = now.getUTCDay() // 0 = Sunday
  const diff = day === 0 ? 6 : day - 1
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - diff))
  return monday
}

// Monday cron (notify.yml): weekly digest for users active in the last 14
// days. Everything is per-user queries over small windows; recipients are
// capped well inside the daily email budget.
export async function GET(req: NextRequest) {
  const guard = requireCronSecret(req)
  if (guard) return guard

  const supabase = createSupabaseAdminClient()
  const weekStart = mondayOfCurrentWeekUTC()
  const lastWeekStart = new Date(weekStart.getTime() - 7 * 86_400_000)
  const lastWeekStartIso = lastWeekStart.toISOString()
  const lastWeekStartDay = lastWeekStartIso.slice(0, 10)

  // Active = logged a match or played the daily game in the last 14 days
  const fourteenDaysAgo = new Date(Date.now() - 14 * 86_400_000).toISOString()
  const [{ data: recentLogs }, { data: recentPlays }] = await Promise.all([
    supabase.from('user_match_logs').select('user_id').gte('watched_at', fourteenDaysAgo),
    supabase.from('user_daily_plays').select('user_id').gte('day', fourteenDaysAgo.slice(0, 10)),
  ])
  const active = [...new Set([
    ...(recentLogs ?? []).map(r => r.user_id),
    ...(recentPlays ?? []).map(r => r.user_id),
  ])].slice(0, 80)
  if (active.length === 0) return NextResponse.json({ sent: 0, candidates: 0 })

  // Batched context for all recipients at once
  const [
    { data: users },
    { data: weekLogs },
    { data: board },
    { data: authUsers },
  ] = await Promise.all([
    supabase.from('users')
      .select('id, username, favorite_team_id')
      .in('id', active),
    supabase.from('user_match_logs')
      .select('user_id')
      .in('user_id', active)
      .gte('watched_at', lastWeekStartIso),
    supabase.from('weekly_leaderboard')
      .select('user_id, points')
      .eq('week_start', lastWeekStartDay)
      .order('points', { ascending: false })
      .limit(200),
    supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ])

  const logCounts = new Map<string, number>()
  for (const l of weekLogs ?? []) logCounts.set(l.user_id, (logCounts.get(l.user_id) ?? 0) + 1)
  const rankById = new Map<string, number>()
  ;(board ?? []).forEach((row, i) => rankById.set(row.user_id, i + 1))
  const emailById = new Map<string, string>()
  for (const u of authUsers?.users ?? []) if (u.email) emailById.set(u.id, u.email)

  let sent = 0
  for (const u of users ?? []) {
    const to = emailById.get(u.id)
    if (!to || !u.username) continue

    // Likes received on this user's comments during last week
    const { count: likesReceived } = await supabase
      .from('comment_likes')
      .select('id, comment:comments!inner(user_id)', { count: 'exact', head: true })
      .eq('comment.user_id', u.id)
      .gte('created_at', lastWeekStartIso)

    // Favorite team's next fixture
    let nextFixture: string | null = null
    if (u.favorite_team_id) {
      const { data: fx } = await supabase
        .from('matches')
        .select(`
          kickoff_at,
          home_team:teams!matches_home_team_id_fkey(name),
          away_team:teams!matches_away_team_id_fkey(name)
        `)
        .or(`home_team_id.eq.${u.favorite_team_id},away_team_id.eq.${u.favorite_team_id}`)
        .eq('status', 'scheduled')
        .gte('kickoff_at', new Date().toISOString())
        .order('kickoff_at', { ascending: true })
        .limit(1)
      const m = (fx?.[0] ?? null) as Record<string, { name?: string } | string> | null
      if (m) {
        nextFixture = `${(m.home_team as { name?: string })?.name ?? '?'} vs ${(m.away_team as { name?: string })?.name ?? '?'}`
      }
    }

    const digest = weeklyDigestEmail({
      username: u.username,
      logsThisWeek: logCounts.get(u.id) ?? 0,
      likesReceived: likesReceived ?? 0,
      leaderboardRank: rankById.get(u.id) ?? null,
      nextFixture,
    })
    const result = await sendEmail({ userId: u.id, to, type: 'weekly_digest', ...digest })
    if (result === 'sent') sent++
    if (result === 'skipped_budget') break
  }

  return NextResponse.json({ sent, candidates: active.length })
}
