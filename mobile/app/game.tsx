import { useCallback, useState } from 'react'
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Image } from 'expo-image'
import Avatar from '../components/Avatar'
import { Screen, Loading } from '../components/UI'
import { colors, radius, spacing } from '../constants/theme'

type GameMatch = {
  id: string
  kickoff_at: string
  home: string
  away: string
  homeLogo: string | null
  awayLogo: string | null
  competition: string | null
  myHome: string
  myAway: string
  saved: boolean
}

type LeaderRow = {
  username: string
  avatar_url: string | null
  points: number
  predictions: number
  exact_hits: number
  isModel?: boolean
  isYou?: boolean
}

function weekStartISO(d = new Date()): string {
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() - day + 1)
  return date.toISOString().slice(0, 10)
}

function formatKickoff(iso: string) {
  const d = new Date(iso)
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) +
    ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

export default function GameScreen() {
  const { session } = useAuth()
  const router = useRouter()
  const [matches, setMatches] = useState<GameMatch[]>([])
  const [board, setBoard] = useState<LeaderRow[]>([])
  const [boardLabel, setBoardLabel] = useState('Weekly table')
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function loadBoard(weekStart: string): Promise<LeaderRow[]> {
    const [usersRes, modelRes] = await Promise.all([
      supabase.from('weekly_leaderboard')
        .select('user_id, points, predictions, exact_hits')
        .eq('week_start', weekStart)
        .order('points', { ascending: false })
        .limit(50),
      supabase.from('model_weekly_points')
        .select('points, predictions')
        .eq('week_start', weekStart)
        .maybeSingle(),
    ])
    const rows = (usersRes.data ?? []) as any[]
    const profiles: Record<string, { username: string; avatar_url: string | null }> = {}
    if (rows.length > 0) {
      const { data: users } = await supabase
        .from('users').select('id, username, avatar_url').in('id', rows.map((r) => r.user_id))
      for (const u of users ?? []) profiles[u.id] = u
    }
    const board: LeaderRow[] = rows
      .filter((r) => profiles[r.user_id])
      .map((r) => ({
        username: profiles[r.user_id].username,
        avatar_url: profiles[r.user_id].avatar_url,
        points: r.points,
        predictions: r.predictions,
        exact_hits: r.exact_hits,
        isYou: r.user_id === session?.user.id,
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

  async function load() {
    const now = new Date()
    const { data: rows } = await supabase
      .from('matches')
      .select(`
        id, kickoff_at,
        home_team:teams!matches_home_team_id_fkey(name, logo_url),
        away_team:teams!matches_away_team_id_fkey(name, logo_url),
        season:seasons(competition:competitions(name))
      `)
      .eq('status', 'scheduled')
      .gte('kickoff_at', now.toISOString())
      .lte('kickoff_at', new Date(now.getTime() + 7 * 86400000).toISOString())
      .order('kickoff_at', { ascending: true })
      .limit(20)

    const list = (rows ?? []) as any[]
    const picks: Record<string, { home_score: number; away_score: number }> = {}
    if (session && list.length > 0) {
      const { data } = await supabase
        .from('user_predictions')
        .select('match_id, home_score, away_score')
        .eq('user_id', session.user.id)
        .in('match_id', list.map((m) => m.id))
      for (const p of data ?? []) picks[p.match_id] = p
    }

    setMatches(list.map((m) => ({
      id: m.id,
      kickoff_at: m.kickoff_at,
      home: m.home_team?.name ?? '—',
      away: m.away_team?.name ?? '—',
      homeLogo: m.home_team?.logo_url ?? null,
      awayLogo: m.away_team?.logo_url ?? null,
      competition: m.season?.competition?.name ?? null,
      myHome: picks[m.id] !== undefined ? String(picks[m.id].home_score) : '',
      myAway: picks[m.id] !== undefined ? String(picks[m.id].away_score) : '',
      saved: picks[m.id] !== undefined,
    })))

    const thisWeek = await loadBoard(weekStartISO())
    if (thisWeek.filter((r) => !r.isModel).length > 0) {
      setBoard(thisWeek)
      setBoardLabel('Weekly table')
    } else {
      const lastWeek = await loadBoard(weekStartISO(new Date(Date.now() - 7 * 86400000)))
      setBoard(lastWeek)
      setBoardLabel(lastWeek.length > 0 ? "Last week's table" : 'Weekly table')
    }
    setLoading(false)
  }

  useFocusEffect(
    useCallback(() => {
      load()
    }, [session?.user.id])
  )

  function updatePick(id: string, field: 'myHome' | 'myAway', value: string) {
    const clean = value.replace(/[^0-9]/g, '').slice(0, 2)
    setMatches((prev) => prev.map((m) => (m.id === id ? { ...m, [field]: clean, saved: false } : m)))
  }

  async function savePick(m: GameMatch) {
    if (!session) {
      router.push('/login')
      return
    }
    if (m.myHome === '' || m.myAway === '') return
    setSavingId(m.id)
    setError(null)
    const { error: saveError } = await supabase.from('user_predictions').upsert(
      {
        user_id: session.user.id,
        match_id: m.id,
        home_score: Number(m.myHome),
        away_score: Number(m.myAway),
      },
      { onConflict: 'user_id,match_id' }
    )
    setSavingId(null)
    if (saveError) {
      setError(saveError.message.includes('locked') ? 'That match has already kicked off.' : saveError.message)
      return
    }
    setMatches((prev) => prev.map((x) => (x.id === m.id ? { ...x, saved: true } : x)))
  }

  if (loading) return <Screen><Loading /></Screen>

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          Call the exact score before kickoff. Exact score is worth 5 points, correct result 3.
          The table resets every Monday and our AI plays too.
        </Text>
        {error && <Text style={styles.error}>{error}</Text>}

        <Text style={styles.sectionTitle}>This week's matches</Text>
        {matches.length === 0 ? (
          <Text style={styles.empty}>No upcoming matches to predict right now.</Text>
        ) : (
          matches.map((m) => (
            <View key={m.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.comp} numberOfLines={1}>{m.competition ?? ''}</Text>
                <Text style={styles.kickoff}>{formatKickoff(m.kickoff_at)}</Text>
              </View>
              <View style={styles.pickRow}>
                <Text style={[styles.team, { textAlign: 'right' }]} numberOfLines={2}>{m.home}</Text>
                {m.homeLogo ? <Image source={{ uri: m.homeLogo }} style={styles.teamLogo} contentFit="contain" /> : null}
                <TextInput
                  style={styles.scoreInput}
                  value={m.myHome}
                  onChangeText={(v) => updatePick(m.id, 'myHome', v)}
                  keyboardType="number-pad"
                  placeholder="-"
                  placeholderTextColor={colors.textFaint}
                  maxLength={2}
                />
                <Text style={styles.colon}>:</Text>
                <TextInput
                  style={styles.scoreInput}
                  value={m.myAway}
                  onChangeText={(v) => updatePick(m.id, 'myAway', v)}
                  keyboardType="number-pad"
                  placeholder="-"
                  placeholderTextColor={colors.textFaint}
                  maxLength={2}
                />
                {m.awayLogo ? <Image source={{ uri: m.awayLogo }} style={styles.teamLogo} contentFit="contain" /> : null}
                <Text style={styles.team} numberOfLines={2}>{m.away}</Text>
              </View>
              <View style={styles.saveRow}>
                {m.saved ? (
                  <Text style={styles.savedText}>✓ Pick saved</Text>
                ) : (
                  <Pressable
                    onPress={() => savePick(m)}
                    disabled={m.myHome === '' || m.myAway === '' || savingId === m.id}
                    style={[
                      styles.saveBtn,
                      (m.myHome === '' || m.myAway === '') && { opacity: 0.4 },
                    ]}
                  >
                    <Text style={styles.saveBtnText}>
                      {savingId === m.id ? 'Saving...' : 'Save pick'}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          ))
        )}

        <Text style={styles.sectionTitle}>{boardLabel}</Text>
        {board.length === 0 ? (
          <Text style={styles.empty}>
            No settled predictions yet. Make your picks and check back after the matches finish.
          </Text>
        ) : (
          <View style={styles.board}>
            {board.map((row, i) => (
              <View
                key={`${row.username}-${i}`}
                style={[
                  styles.boardRow,
                  row.isYou && { backgroundColor: 'rgba(200,120,42,0.08)' },
                  row.isModel && { backgroundColor: 'rgba(79,191,191,0.06)' },
                ]}
              >
                <Text style={[styles.rank, i < 3 && { color: colors.gold }]}>{i + 1}</Text>
                {row.isModel ? (
                  <Text style={{ fontSize: 16 }}>🤖</Text>
                ) : (
                  <Avatar url={row.avatar_url} username={row.username} size={24} />
                )}
                <Text
                  style={[
                    styles.boardName,
                    row.isModel && { color: colors.teal },
                    row.isYou && { color: colors.orange },
                  ]}
                  numberOfLines={1}
                  onPress={() => !row.isModel && router.push(`/member/${row.username}`)}
                >
                  {row.username}{row.isYou ? ' (you)' : ''}
                </Text>
                <Text style={styles.boardMeta}>{row.predictions} picks</Text>
                <Text style={styles.boardPoints}>{row.points}</Text>
              </View>
            ))}
          </View>
        )}
        <Text style={styles.rules}>Exact score: 5 pts. Correct result: 3 pts.</Text>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 60 },
  intro: { color: colors.textSub, fontSize: 13, lineHeight: 19 },
  error: { color: colors.red, fontSize: 13, marginTop: spacing.sm },
  sectionTitle: {
    color: colors.text, fontSize: 13, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 1,
    marginTop: spacing.xl, marginBottom: spacing.sm,
  },
  empty: { color: colors.textFaint, fontSize: 13, fontStyle: 'italic' },
  card: {
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  comp: { color: colors.textSub, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, flex: 1 },
  kickoff: { color: colors.textFaint, fontSize: 11 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  team: { color: colors.text, fontSize: 13, fontWeight: '500', flex: 1 },
  teamLogo: { width: 22, height: 22 },
  scoreInput: {
    width: 42, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.borderLight,
    borderRadius: radius.sm, color: colors.text, fontSize: 16, fontWeight: '700',
    textAlign: 'center', paddingVertical: 6,
  },
  colon: { color: colors.textFaint, fontSize: 16 },
  saveRow: { alignItems: 'center', marginTop: spacing.sm },
  savedText: { color: colors.green, fontSize: 12, fontWeight: '600' },
  saveBtn: {
    backgroundColor: colors.orange, borderRadius: radius.sm,
    paddingVertical: 6, paddingHorizontal: 18,
  },
  saveBtnText: { color: '#1a1a1a', fontSize: 12, fontWeight: '700' },
  board: {
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, overflow: 'hidden',
  },
  boardRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingVertical: 10, paddingHorizontal: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  rank: { color: colors.textFaint, fontSize: 12, fontWeight: '700', width: 20 },
  boardName: { color: '#c8946a', fontSize: 13, fontWeight: '600', flex: 1 },
  boardMeta: { color: colors.textFaint, fontSize: 11 },
  boardPoints: { color: colors.text, fontSize: 14, fontWeight: '700', minWidth: 28, textAlign: 'right' },
  rules: { color: colors.textFaint, fontSize: 11, marginTop: spacing.sm },
})
