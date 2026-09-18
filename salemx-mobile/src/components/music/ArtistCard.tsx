import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import type {
  SearchArtist,
} from '../../types/artist'

import {
  colors,
  radius,
  spacing,
} from '../../theme'

type ArtistCardProps = {
  artist: SearchArtist
  onPress?: () => void
}

export function ArtistCard({
  artist,
  onPress,
}: ArtistCardProps) {
  const initial =
    artist.name
      .trim()
      .charAt(0)
      .toUpperCase() || 'A'

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        `Open ${artist.name}`
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        pressed && styles.pressed,
      ]}
    >
      {artist.profile_image_url ? (
        <Image
          accessibilityLabel={
            `${artist.name} profile`
          }
          source={{
            uri: artist.profile_image_url,
          }}
          resizeMode="cover"
          style={styles.image}
        />
      ) : (
        <View
          style={[
            styles.image,
            styles.fallback,
          ]}
        >
          <Text
            style={styles.fallbackText}
          >
            {initial}
          </Text>
        </View>
      )}

      <Text
        numberOfLines={1}
        style={styles.name}
      >
        {artist.name}
      </Text>

      <Text style={styles.label}>
        Artist
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    width: 112,
    alignItems: 'center',
  },

  image: {
    width: 104,
    height: 104,
    borderRadius: radius.pill,
    backgroundColor:
      colors.surfaceElevated,
  },

  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },

  fallbackText: {
    color: colors.primaryOrange,
    fontSize: 28,
    fontWeight: '800',
  },

  name: {
    width: '100%',
    marginTop: spacing.sm,
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },

  label: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
  },

  pressed: {
    opacity: 0.72,
  },
})
