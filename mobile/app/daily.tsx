import { useCallback, useState } from 'react'
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { useFocusEffect, useRouter } from 'expo-router'
import { supabase } from '../lib/supabase'
import { getDailyMatch, todayUTC, dailyPoints, computeDailyStreak, DailyMatch } from '../lib/daily'
import { useAuth } from '../lib/auth'
import { Screen, Loading, Empty, Button } from '../components/UI'
import { formatDate } from '../lib/format'
import { colors, radius, spacing } from '../constants/theme'

type Played = {
  homeGuess: number
  awayGuess: number
  points: number
  streak: number
}

export default function DailyScreen() {
  const { session } = useAuth()
  const router = useRouter()
  const [match, setMatch] = useState<DailyMatch | null>(null)
  const [played, setPlayed] = useState<Played | null>(null)
  const [home, setHome] = useState('')
  const [away, setAway] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function loadStreak(userId: string, day: string): Promise<number> {
    const { data } = await supabase
      .from('user_daily_plays')
      .select('day')
      .eq('user_id', userId)
      .order('day', { ascending: false })
      .limit(60)
    return computeDailyStreak(((data ?? []) as { day: string }[]).map((p) => p.day), day)
  }

  useFocusEffect(
    useCallback(() => {
      let active = true
      async function load() {
        const day = todayUTC()
        const m = await getDailyMatch(day)
        if (!active) return
        setMatch(m)
        if (session && m) {
          const { data: play } = await supabase
            .from('user_daily_plays')
            .select('home_guess, away_guess, points')
            .eq('user_id', session.user.id)
            .eq('day', day)
            .maybeSingle()
          if (!active) return
          if (play) {
            const streak = await loadStreak(session.user.id, day)
            if (!active) return
            setPlayed({
              homeGuess: play.home_guess,
              awayGuess: play.away_guess,
              points: play.points,
              streak,
            })
          } else {
            setPlayed(null)
          }
        }
        setLoading(false)
      }
      load()
      return () => {
        active = false
      }
    }, [session?.user.id])
  )

  async function submit() {
    if (!session) {
      router.push('/login')
      return
    }
    if (!match || home === '' || away === '' || submitting) return
    setSubmitting(true)
    setError(null)
    const day = todayUTC()
    const points = dailyPoints(Number(home), Number(away), match.home_score, match.away_score)
    const { error: insertError } = await supabase.from('user_daily_plays').insert({
      user_id: session.user.id,
      day,
      match_id: match.id,
      home_guess: Number(home),
      away_guess: Number(away),
      points,
    })
    if (insertError) {
      setError(insertError.message.includes('duplicate') ? 'You already played today.' : insertError.message)
      setSubmitting(false)
      return
    }
    const streak = await loadStreak(session.user.id, day)
    setPlayed({ homeGuess: Number(home), awayGuess: Number(away), points, streak })
    setSubmitting(false)
  }

  if (loading) return <Screen><Loading /></Screen>
  if (!match) return <Screen><Empty text="No archive matches available yet." /></Screen>

  const resultLine = played
    ? played.points === 2
      ? 'Perfect! You nailed the exact score.'
      : played.points === 1
        ? 'Close! Right result, wrong score.'
        : 'Not this time. Tomorrow is a new match.'
    : null

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          One match from the archive, every day, same for everyone.
          Exact score is 2 points, right result is 1. Keep the streak alive.
        </Text>

        <View style={styles.card}>
          <Text style={styles.comp}>
            {(match.competition ?? 'Football').toUpperCase()}{match.seasonYear ? ` · ${match.seasonYear}` : ''}
          </Text>
          <Text style={styles.date}>
            {formatDate(match.kickoff_at)}{match.venue ? ` · ${match.venue}` : ''}
          </Text>

          <View style={styles.teamsRow}>
            <View style={styles.teamCol}>
              {match.homeLogo ? (
                <Image source={{ uri: match.homeLogo }} style={styles.logo} contentFit="contain" />
              ) : <View style={[styles.logo, styles.logoPh]} />}
              <Text style={styles.teamName} numberOfLines={2}>{match.home}</Text>
            </View>

            {played ? (
              <Text style={styles.finalScore}>{match.home_score} – {match.away_score}</Text>
            ) : (
              <View style={styles.inputs}>
                <TextInput
                  style={styles.scoreInput}
                  value={home}
                  onChangeText={(v) => setHome(v.replace(/[^0-9]/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  placeholder="-"
                  placeholderTextColor={colors.textFaint}
                />
                <Text style={styles.colon}>:</Text>
                <TextInput
                  style={styles.scoreInput}
                  value={away}
                  onChangeText={(v) => setAway(v.replace(/[^0-9]/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  placeholder="-"
                  placeholderTextColor={colors.textFaint}
                />
              </View>
            )}

            <View style={styles.teamCol}>
              {match.awayLogo ? (
                <Image source={{ uri: match.awayLogo }} style={styles.logo} contentFit="contain" />
              ) : <View style={[styles.logo, styles.logoPh]} />}
              <Text style={styles.teamName} numberOfLines={2}>{match.away}</Text>
            </View>
          </View>

          {played ? (
            <View style={styles.resultBox}>
              <Text style={[
                styles.resultText,
                { color: played.points === 2 ? colors.green : played.points === 1 ? colors.gold : colors.red },
              ]}>
                {resultLine}
              </Text>
              <Text style={styles.resultMeta}>
                Your guess: {played.homeGuess} – {played.awayGuess}
                {played.points > 0 ? `  ·  +${played.points} pts` : ''}
              </Text>
              {played.streak > 0 && (
                <Text style={styles.streak}>🔥 {played.streak} day streak</Text>
              )}
              <Pressable onPress={() => router.push(`/match/${match.id}`)}>
                <Text style={styles.matchLink}>See the full match →</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ marginTop: spacing.lg }}>
              <Button
                title={submitting ? 'Checking...' : 'Lock it in'}
                onPress={submit}
                loading={submitting}
                disabled={home === '' || away === ''}
              />
              {error && <Text style={styles.error}>{error}</Text>}
            </View>
          )}
        </View>
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: 40 },
  intro: { color: colors.textSub, fontSize: 13, lineHeight: 19, marginBottom: spacing.lg },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.xl,
    alignItems: 'center',
  },
  comp: { color: colors.textSub, fontSize: 11, letterSpacing: 1 },
  date: { color: colors.textFaint, fontSize: 11, marginTop: 4, marginBottom: spacing.lg },
  teamsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  teamCol: { flex: 1, alignItems: 'center', gap: 6 },
  logo: { width: 52, height: 52 },
  logoPh: { backgroundColor: colors.cardAlt, borderRadius: 26 },
  teamName: { color: colors.text, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  inputs: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  scoreInput: {
    width: 48,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.sm,
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 10,
  },
  colon: { color: colors.textFaint, fontSize: 18 },
  finalScore: { color: colors.text, fontSize: 32, fontWeight: '800' },
  resultBox: { alignItems: 'center', marginTop: spacing.lg, gap: 6 },
  resultText: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  resultMeta: { color: colors.textSub, fontSize: 12 },
  streak: { color: colors.orangeHover, fontSize: 14, fontWeight: '700', marginTop: 2 },
  matchLink: { color: colors.orange, fontSize: 13, fontWeight: '600', marginTop: spacing.sm },
  error: { color: colors.red, fontSize: 13, marginTop: spacing.sm, textAlign: 'center' },
})
