import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import type {
  DiscoveryGenre,
} from '../../types/discovery'

import {
  colors,
  radius,
  spacing,
} from '../../theme'

type GenreCardProps = {
  genre: DiscoveryGenre
  onPress?: () => void
}

export function GenreCard({
  genre,
  onPress,
}: GenreCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        `Browse ${genre.name}`
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.accent} />

      <Text
        numberOfLines={1}
        style={styles.name}
      >
        {genre.name}
      </Text>

      <Text style={styles.count}>
        {genre.track_count === 1
          ? '1 track'
          : `${genre.track_count} tracks`}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    overflow: 'hidden',
    width: '48%',
    minHeight: 92,
    padding: spacing.lg,
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor:
      colors.surfaceSoft,
  },

  accent: {
    position: 'absolute',
    top: -32,
    right: -24,
    width: 92,
    height: 92,
    borderRadius: radius.pill,
    backgroundColor:
      'rgba(255,94,58,0.18)',
  },

  name: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
  },

  count: {
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 9,
  },

  pressed: {
    opacity: 0.72,
  },
})
