import { useEffect, useState } from 'react'
import { FlatList, View, Text, Pressable, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { supabase, Competition } from '../../lib/supabase'
import { Screen, Loading, Empty } from '../../components/UI'
import { colors, radius, spacing } from '../../constants/theme'

// Same display priority as the web leagues page
const PRIORITY = [
  'premier-league', 'la-liga', 'serie-a', 'bundesliga', 'ligue-1',
  'champions-league', 'europa-league', 'super-lig',
]

export default function LeaguesScreen() {
  const router = useRouter()
  const [leagues, setLeagues] = useState<Competition[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase
      .from('competitions')
      .select('id, name, slug, country, logo_url')
      .then(({ data }) => {
        const sorted = ((data as Competition[]) ?? []).sort((a, b) => {
          const ai = PRIORITY.indexOf(a.slug)
          const bi = PRIORITY.indexOf(b.slug)
          if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
          return a.name.localeCompare(b.name)
        })
        setLeagues(sorted)
        setLoading(false)
      })
  }, [])

  if (loading) return <Screen><Loading /></Screen>

  return (
    <Screen>
      <FlatList
        data={leagues}
        keyExtractor={(l) => l.id}
        numColumns={2}
        columnWrapperStyle={{ gap: spacing.sm }}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Empty text="No leagues yet." />}
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.card, pressed && { borderColor: colors.borderLight }]}
            onPress={() => router.push(`/league/${item.slug}`)}
          >
            {item.logo_url ? (
              <Image source={{ uri: item.logo_url }} style={styles.logo} contentFit="contain" />
            ) : (
              <View style={[styles.logo, styles.logoPlaceholder]} />
            )}
            <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
            {item.country && <Text style={styles.country}>{item.country}</Text>}
          </Pressable>
        )}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  list: { padding: spacing.lg, gap: spacing.sm, paddingBottom: 40 },
  card: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 8,
  },
  logo: { width: 48, height: 48 },
  logoPlaceholder: { backgroundColor: colors.cardAlt, borderRadius: 24 },
  name: { color: colors.text, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  country: { color: colors.textSub, fontSize: 12 },
})
