import { View, Text, Pressable, StyleSheet } from 'react-native'
import { colors } from '../constants/theme'

// Ratings are stored 2-10 in the DB and shown as 1-5 stars (same as web)
export function ratingToStars(rating: number): number {
  return Math.round(rating) / 2
}

export default function Stars({
  value,
  size = 16,
  onRate,
}: {
  value: number // 0-5
  size?: number
  onRate?: (stars: number) => void
}) {
  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = value >= star - 0.5
        const star_ = (
          <Text
            key={star}
            style={{ fontSize: size, color: filled ? colors.gold : colors.textFaint }}
          >
            {filled ? '★' : '☆'}
          </Text>
        )
        if (!onRate) return star_
        return (
          <Pressable key={star} onPress={() => onRate(star)} hitSlop={6}>
            {star_}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 2, alignItems: 'center' },
})
