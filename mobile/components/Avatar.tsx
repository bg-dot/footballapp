import { View, Text, StyleSheet } from 'react-native'
import { Image } from 'expo-image'
import { colors } from '../constants/theme'

export default function Avatar({ url, username, size = 40 }: { url?: string | null; username?: string; size?: number }) {
  if (url) {
    return <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />
  }
  return (
    <View style={[styles.placeholder, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.initial, { fontSize: size * 0.45 }]}>
        {(username?.[0] ?? '?').toUpperCase()}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  placeholder: {
    backgroundColor: colors.cardAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { color: colors.textSub, fontWeight: '600' },
})
