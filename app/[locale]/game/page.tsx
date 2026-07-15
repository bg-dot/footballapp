import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server'
import Link from 'next/link'
import PredictionForm, { GameMatch } from './PredictionForm'

export const dynamic = 'force-dynamic'

type DbRow = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

type LeaderRow = {
  username: string | null
  avatar_url: string | null
  points: number
  predictions: number
  exact_hits: number
  isModel?: boolean
  isYou?: boolean
}

function weekStartISO(d = new Date()): string {
  // Monday-based week start, matching Postgres date_trunc('week', ...)
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() - day + 1)
  return date.toISOString().slice(0, 10)
}

async function getUpcoming(userId: string | null): Promise<GameMatch[]> {
  const supabase = createSupabaseAdminClient()
  const now = new Date()
  const inSevenDays = new Date(now.getTime() + 7 * 86400000)

  const { data: matches } = await supabase
    .from('matches')
    .select(`
      id, kickoff_at,
      home_team:teams!matches_home_team_id_fkey(name, logo_url),
      away_team:teams!matches_away_team_id_fkey(name, logo_url),
      season:seasons(competition:competitions(name, logo_url))
    `)
    .eq('status', 'scheduled')
    .gte('kickoff_at', now.toISOString())
    .lte('kickoff_at', inSevenDays.toISOString())
    .order('kickoff_at', { ascending: true })
    .limit(20)

  const rows = (matches ?? []) as DbRow[]
  const myPicks: Record<string, { home_score: number; away_score: number }> = {}
  if (userId && rows.length > 0) {
    const { data: picks } = await supabase
      .from('user_predictions')
      .select('match_id, home_score, away_score')
      .eq('user_id', userId)
      .in('match_id', rows.map(m => m.id))
    for (const p of picks ?? []) myPicks[p.match_id] = p
  }

  return rows.map(m => ({
    id: m.id,
    kickoff_at: m.kickoff_at,
    home: m.home_team?.name ?? '—',
    away: m.away_team?.name ?? '—',
    homeLogo: m.home_team?.logo_url ?? null,
    awayLogo: m.away_team?.logo_url ?? null,
    competition: m.season?.competition?.name ?? null,
    competitionLogo: m.season?.competition?.logo_url ?? null,
    myHome: myPicks[m.id]?.home_score ?? null,
    myAway: myPicks[m.id]?.away_score ?? null,
  }))
}

async function getLeaderboard(weekStart: string, userId: string | null): Promise<LeaderRow[]> {
  const supabase = createSupabaseAdminClient()

  const [usersRes, modelRes] = await Promise.all([
    supabase
      .from('weekly_leaderboard')
      .select('user_id, points, predictions, exact_hits')
      .eq('week_start', weekStart)
      .order('points', { ascending: false })
      .limit(50),
    supabase
      .from('model_weekly_points')
      .select('points, predictions')
      .eq('week_start', weekStart)
      .maybeSingle(),
  ])

  const rows = (usersRes.data ?? []) as DbRow[]
  const userIds = rows.map(r => r.user_id)
  const profiles: Record<string, { username: string; avatar_url: string | null }> = {}
  if (userIds.length > 0) {
    const { data: users } = await supabase
      .from('users')
      .select('id, username, avatar_url')
      .in('id', userIds)
    for (const u of users ?? []) profiles[u.id] = u
  }

  const board: LeaderRow[] = rows
    .filter(r => profiles[r.user_id])
    .map(r => ({
      username: profiles[r.user_id].username,
      avatar_url: profiles[r.user_id].avatar_url,
      points: r.points,
      predictions: r.predictions,
      exact_hits: r.exact_hits,
      isYou: r.user_id === userId,
    }))

  if (modelRes.data) {
    board.push({
      username: '90X AI',
      avatar_url: null,
      points: modelRes.data.points,
      predictions: modelRes.data.predictions,
      exact_hits: 0,
      isModel: true,
    })
  }

  return board.sort((a, b) => b.points - a.points).slice(0, 20)
}

// Month/all-time boards aggregate the weekly_leaderboard rows in one paged
// read (grouping client-side avoids needing a new DB view; row volume is a
// few hundred per week at current scale, capped below).
async function getAggregateLeaderboard(
  sinceWeekStart: string | null,
  userId: string | null
): Promise<LeaderRow[]> {
  const supabase = createSupabaseAdminClient()
  const CHUNK = 1000
  const MAX_ROWS = 20_000
  const rows: DbRow[] = []

  for (let from = 0; from < MAX_ROWS; from += CHUNK) {
    let query = supabase
      .from('weekly_leaderboard')
      .select('user_id, points, predictions, exact_hits, week_start')
      .order('week_start', { ascending: false })
      .range(from, from + CHUNK - 1)
    if (sinceWeekStart) query = query.gte('week_start', sinceWeekStart)
    const { data, error } = await query
    if (error || !data || data.length === 0) break
    rows.push(...(data as DbRow[]))
    if (data.length < CHUNK) break
  }

  const byUser = new Map<string, { points: number; predictions: number; exact_hits: number }>()
  for (const r of rows) {
    const agg = byUser.get(r.user_id) ?? { points: 0, predictions: 0, exact_hits: 0 }
    agg.points += r.points ?? 0
    agg.predictions += r.predictions ?? 0
    agg.exact_hits += r.exact_hits ?? 0
    byUser.set(r.user_id, agg)
  }

  const top = [...byUser.entries()].sort((a, b) => b[1].points - a[1].points).slice(0, 20)

  const profiles: Record<string, { username: string; avatar_url: string | null }> = {}
  if (top.length > 0) {
    const { data: users } = await supabase
      .from('users')
      .select('id, username, avatar_url')
      .in('id', top.map(([id]) => id))
    for (const u of users ?? []) profiles[u.id] = u
  }

  const board: LeaderRow[] = top
    .filter(([id]) => profiles[id])
    .map(([id, agg]) => ({
      username: profiles[id].username,
      avatar_url: profiles[id].avatar_url,
      points: agg.points,
      predictions: agg.predictions,
      exact_hits: agg.exact_hits,
      isYou: id === userId,
    }))

  // The model competes here too — same aggregation window
  let modelQuery = supabase.from('model_weekly_points').select('points, predictions')
  if (sinceWeekStart) modelQuery = modelQuery.gte('week_start', sinceWeekStart)
  const { data: modelRows } = await modelQuery
  if (modelRows && modelRows.length > 0) {
    board.push({
      username: '90X AI',
      avatar_url: null,
      points: modelRows.reduce((sum, r) => sum + (r.points ?? 0), 0),
      predictions: modelRows.reduce((sum, r) => sum + (r.predictions ?? 0), 0),
      exact_hits: 0,
      isModel: true,
    })
  }

  return board.sort((a, b) => b.points - a.points).slice(0, 20)
}

type BoardRange = 'week' | 'month' | 'all'

async function getGameData(userId: string | null, range: BoardRange) {
  const thisWeek = weekStartISO()
  const lastWeek = weekStartISO(new Date(Date.now() - 7 * 86400000))

  if (range === 'week') {
    const [upcoming, board, lastBoard] = await Promise.all([
      getUpcoming(userId),
      getLeaderboard(thisWeek, userId),
      getLeaderboard(lastWeek, userId),
    ])
    return { upcoming, board, lastBoard }
  }

  // Month = weeks starting in the current calendar month; all = full history
  const monthStart = new Date().toISOString().slice(0, 8) + '01'
  const [upcoming, board] = await Promise.all([
    getUpcoming(userId),
    getAggregateLeaderboard(range === 'month' ? monthStart : null, userId),
  ])
  return { upcoming, board, lastBoard: [] as LeaderRow[] }
}

export default async function GamePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>
}) {
  const authClient = await createSupabaseServerClient()
  const { data: { user } } = await authClient.auth.getUser()
  const userId = user?.id ?? null

  const { range: rangeParam } = await searchParams
  const range: BoardRange = rangeParam === 'month' || rangeParam === 'all' ? rangeParam : 'week'

  const { upcoming, board, lastBoard } = await getGameData(userId, range)

  // Current week often has no finished matches yet, so fall back to last week
  const showLast = range === 'week' && board.filter(r => !r.isModel).length === 0 && lastBoard.length > 0
  const activeBoard = showLast ? lastBoard : board

  const rangeTabs: { key: BoardRange; label: string; href: string }[] = [
    { key: 'week', label: 'Week', href: '/game' },
    { key: 'month', label: 'Month', href: '/game?range=month' },
    { key: 'all', label: 'All-time', href: '/game?range=all' },
  ]

  return (
    <div className="container" style={{ padding: '48px 20px' }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '28px', fontWeight: 700, color: '#eee8dc', marginBottom: '8px' }}>
        Beat the Model
      </h1>
      <p style={{ fontSize: '14px', color: '#8a8278', marginBottom: '32px', maxWidth: '640px' }}>
        Call the exact score before kickoff. Exact score earns 5 points, correct result earns 3.
        Rankings reset every Monday, and our AI plays too. Think you can beat it?
      </p>

      <Link href="/daily" style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
        padding: '12px 18px', marginBottom: '28px', textDecoration: 'none',
      }}>
        <span style={{ fontSize: '14px', color: '#ddd8cc', fontWeight: 600 }}>
          🗓 Daily score: one archive match a day, guess how it ended
        </span>
        <span style={{ fontSize: '13px', color: '#c8782a', fontWeight: 700 }}>Play →</span>
      </Link>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '40px' }} className="game-grid">
        <div>
          <h2 style={{ fontSize: '13px', fontWeight: 700, color: '#ddd8cc', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '14px' }}>
            This week&apos;s matches
          </h2>
          <PredictionForm matches={upcoming} isLoggedIn={!!user} />
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 700, color: '#ddd8cc', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              {range === 'all' ? 'All-time table' : range === 'month' ? 'Monthly table' : showLast ? "Last week's table" : 'Weekly table'}
            </h2>
            <div style={{ display: 'flex', gap: '4px' }}>
              {rangeTabs.map(tab => (
                <Link
                  key={tab.key}
                  href={tab.href}
                  style={{
                    fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '3px',
                    color: range === tab.key ? '#1a1a1a' : '#8a8278',
                    background: range === tab.key ? '#c8782a' : '#222222',
                    border: `1px solid ${range === tab.key ? '#c8782a' : '#2e2e2e'}`,
                  }}
                >
                  {tab.label}
                </Link>
              ))}
            </div>
          </div>
          {activeBoard.length === 0 ? (
            <div style={{
              background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
              padding: '20px', color: '#8a8278', fontSize: '13px',
            }}>
              No settled predictions yet this week. Make your picks and check back after the matches finish.
            </div>
          ) : (
            <div style={{ background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px', overflow: 'hidden' }}>
              {activeBoard.map((row, i) => (
                <div
                  key={`${row.username}-${i}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 14px',
                    borderBottom: '1px solid #282828',
                    background: row.isYou ? 'rgba(200,120,42,0.08)' : row.isModel ? 'rgba(79,191,191,0.06)' : 'transparent',
                  }}
                >
                  <span style={{ width: '20px', fontSize: '12px', color: i < 3 ? '#c8a040' : '#525050', fontWeight: 700 }}>
                    {i + 1}
                  </span>
                  {row.isModel ? (
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#4fbfbf', flex: 1, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{
                        width: 24, height: 24, borderRadius: '50%', background: 'rgba(79,191,191,0.15)',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px',
                      }}>🤖</span>
                      {row.username}
                    </span>
                  ) : (
                    <Link
                      href={`/members/${row.username}`}
                      style={{ fontSize: '13px', fontWeight: 600, color: row.isYou ? '#c8782a' : '#c8946a', flex: 1, display: 'flex', alignItems: 'center', gap: '8px' }}
                    >
                      {row.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={row.avatar_url} alt="" style={{ width: 24, height: 24, borderRadius: '50%', objectFit: 'cover' }} />
                      ) : (
                        <span style={{
                          width: 24, height: 24, borderRadius: '50%', background: '#2a2a2a',
                          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '11px', color: '#8a8278', fontWeight: 700,
                        }}>{row.username?.[0]?.toUpperCase()}</span>
                      )}
                      <span>{row.username}{row.isYou ? ' (you)' : ''}</span>
                    </Link>
                  )}
                  <span style={{ fontSize: '11px', color: '#525050' }}>
                    {row.predictions} picks{row.exact_hits > 0 ? ` · ${row.exact_hits} exact` : ''}
                  </span>
                  <span style={{ fontSize: '14px', fontWeight: 700, color: '#ddd8cc', minWidth: '32px', textAlign: 'right' }}>
                    {row.points}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p style={{ fontSize: '11px', color: '#525050', marginTop: '10px', lineHeight: 1.5 }}>
            Exact score: 5 pts. Correct result: 3 pts.{' '}
            {range === 'all' ? 'The table covers every settled prediction.' : range === 'month' ? 'The table covers weeks starting this month.' : 'The table covers matches that kicked off this week.'}
          </p>
        </div>
      </div>
    </div>
  )
}
