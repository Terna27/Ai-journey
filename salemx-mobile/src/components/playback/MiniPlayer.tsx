import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  Artwork,
} from '../music/Artwork'
import {
  usePlayback,
} from '../../context/PlaybackContext'
import {
  colors,
  radius,
  spacing,
} from '../../theme'

type Props = {
  onPress?: () => void
}

export function MiniPlayer({
  onPress,
}: Props) {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    playbackError,
    progress,
    togglePlayPause,
    retry,
  } = usePlayback()

  if (!currentTrack) {
    return null
  }

  const progressPercent =
    Math.max(
      0,
      Math.min(1, progress),
    ) * 100

  return (
    <View style={styles.container}>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width:
                `${progressPercent}%`,
            },
          ]}
        />
      </View>

      <View style={styles.content}>
        <Pressable
          accessibilityLabel={
            `Open Now Playing for ${currentTrack.song_title} by ${currentTrack.artist_name}`
          }
          accessibilityRole="button"
          disabled={!onPress}
          onPress={onPress}
          style={({ pressed }) => [
            styles.trackButton,
            pressed &&
              onPress &&
              styles.pressed,
          ]}
        >
          <Artwork
            label={
              currentTrack.song_title
            }
            size={46}
            uri={
              currentTrack.image_url
            }
          />

          <View style={styles.metadata}>
            <Text
              numberOfLines={1}
              style={styles.title}
            >
              {currentTrack.song_title}
            </Text>

            <Text
              numberOfLines={1}
              style={[
                styles.artist,
                playbackError &&
                  styles.errorText,
              ]}
            >
              {playbackError
                ? 'Playback unavailable'
                : currentTrack.artist_name}
            </Text>
          </View>
        </Pressable>

        {playbackError ? (
          <Pressable
            accessibilityLabel="Retry playback"
            accessibilityRole="button"
            hitSlop={10}
            onPress={retry}
            style={({ pressed }) => [
              styles.controlButton,
              pressed &&
                styles.pressed,
            ]}
          >
            <Text
              style={styles.controlIcon}
            >
              ↻
            </Text>
          </Pressable>
        ) : isBuffering ? (
          <View
            accessibilityLabel="Buffering"
            accessibilityRole="progressbar"
            style={styles.controlButton}
          >
            <ActivityIndicator
              size="small"
              color={
                colors.primaryOrange
              }
            />
          </View>
        ) : (
          <Pressable
            accessibilityLabel={
              isPlaying
                ? 'Pause'
                : 'Play'
            }
            accessibilityRole="button"
            hitSlop={10}
            onPress={
              togglePlayPause
            }
            style={({ pressed }) => [
              styles.controlButton,
              pressed &&
                styles.pressed,
            ]}
          >
            <Text
              style={styles.controlIcon}
            >
              {isPlaying
                ? 'Ⅱ'
                : '▶'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

const styles =
  StyleSheet.create({
    container: {
      backgroundColor:
        colors.surfaceElevated,
      borderTopWidth: 1,
      borderTopColor:
        colors.borderStrong,
    },

    progressTrack: {
      height: 2,
      backgroundColor:
        colors.border,
      overflow: 'hidden',
    },

    progressFill: {
      height: '100%',
      backgroundColor:
        colors.primaryOrange,
    },

    content: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal:
        spacing.md,
      paddingVertical:
        spacing.sm,
    },

    trackButton: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
    },

    metadata: {
      flex: 1,
      minWidth: 0,
      marginLeft: spacing.md,
    },

    title: {
      color:
        colors.textPrimary,
      fontSize: 14,
      fontWeight: '700',
    },

    artist: {
      marginTop: 2,
      color:
        colors.textSecondary,
      fontSize: 12,
    },

    errorText: {
      color: colors.error,
    },

    controlButton: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius:
        radius.pill,
      marginLeft: spacing.sm,
    },

    controlIcon: {
      color:
        colors.textPrimary,
      fontSize: 22,
      fontWeight: '800',
    },

    pressed: {
      opacity: 0.62,
    },
  })
