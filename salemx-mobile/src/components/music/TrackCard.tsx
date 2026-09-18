import {
  Pressable,
  StyleSheet,
  Text,
} from 'react-native'

import type {
  MusicTrack,
} from '../../types/music'

import {
  colors,
  spacing,
} from '../../theme'

import { Artwork } from './Artwork'

type TrackCardProps = {
  track: MusicTrack
  onPress?: () => void
}

export function TrackCard({
  track,
  onPress,
}: TrackCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        `${track.song_title} by ${track.artist_name}`
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        pressed && styles.pressed,
      ]}
    >
      <Artwork
        uri={track.image_url}
        label={`${track.song_title} artwork`}
      />

      <Text
        numberOfLines={1}
        style={styles.title}
      >
        {track.song_title}
      </Text>

      <Text
        numberOfLines={1}
        style={styles.subtitle}
      >
        {track.artist_name}
      </Text>

      {track.genre ? (
        <Text
          numberOfLines={1}
          style={styles.meta}
        >
          {track.genre}
        </Text>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    width: 150,
  },

  title: {
    marginTop: spacing.sm,
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '800',
  },

  subtitle: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 10,
  },

  meta: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
    textTransform: 'capitalize',
  },

  pressed: {
    opacity: 0.72,
  },
})
