import { View, Text, Pressable, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { Match } from '../lib/supabase'
import { matchBlurb } from '../lib/match-blurb'
import { formatDate, formatTime, statusLabel } from '../lib/format'
import { colors, radius, spacing } from '../constants/theme'

function TeamRow({ name, logo, score, dim }: { name: string; logo?: string | null; score: number | null; dim: boolean }) {
  return (
    <View style={styles.teamRow}>
      {logo ? (
        <Image source={{ uri: logo }} style={styles.logo} contentFit="contain" />
      ) : (
        <View style={[styles.logo, styles.logoPlaceholder]} />
      )}
      <Text style={[styles.teamName, dim && { color: colors.textSub }]} numberOfLines={1}>
        {name}
      </Text>
      {score !== null && (
        <Text style={[styles.score, dim && { color: colors.textSub }]}>{score}</Text>
      )}
    </View>
  )
}

export default function MatchCard({ match }: { match: Match }) {
  const router = useRouter()
  const isLive = match.status === 'live' || match.status === 'halftime'
  const finished = match.status === 'finished'
  const homeWon = finished && match.home_score !== null && match.away_score !== null && match.home_score > match.away_score
  const awayWon = finished && match.home_score !== null && match.away_score !== null && match.away_score > match.home_score
  const competition = match.season?.competition

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && { borderColor: colors.borderLight }]}
      onPress={() => router.push(`/match/${match.id}`)}
    >
      <View style={styles.header}>
        <Text style={styles.competition} numberOfLines={1}>
          {competition?.name ?? ''}{match.round ? ` · ${match.round}` : ''}
        </Text>
        {isLive ? (
          <Text style={styles.live}>{statusLabel(match.status)}</Text>
        ) : (
          <Text style={styles.date}>
            {finished ? `${statusLabel(match.status)} · ${formatDate(match.kickoff_at)}` : `${formatDate(match.kickoff_at)} ${formatTime(match.kickoff_at)}`}
          </Text>
        )}
      </View>
      <TeamRow
        name={match.home_team?.name ?? '—'}
        logo={match.home_team?.logo_url}
        score={match.home_score}
        dim={awayWon}
      />
      <TeamRow
        name={match.away_team?.name ?? '—'}
        logo={match.away_team?.logo_url}
        score={match.away_score}
        dim={homeWon}
      />
      <Text style={styles.blurb} numberOfLines={1}>
        {matchBlurb(match)}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  competition: {
    color: colors.textSub,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flex: 1,
    marginRight: spacing.sm,
  },
  date: { color: colors.textFaint, fontSize: 11 },
  live: { color: colors.red, fontSize: 11, fontWeight: '700' },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 20, height: 20 },
  logoPlaceholder: { backgroundColor: colors.cardAlt, borderRadius: 10 },
  teamName: { color: colors.text, fontSize: 15, flex: 1 },
  score: { color: colors.text, fontSize: 15, fontWeight: '700', minWidth: 18, textAlign: 'right' },
  blurb: { color: colors.textFaint, fontSize: 11, fontStyle: 'italic', marginTop: 2 },
})
