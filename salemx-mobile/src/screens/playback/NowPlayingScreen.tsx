import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import {
  useSafeAreaInsets,
} from 'react-native-safe-area-context'

import {
  Artwork,
} from '../../components/music/Artwork'
import {
  usePlayback,
} from '../../context/PlaybackContext'
import {
  colors,
  radius,
  spacing,
} from '../../theme'

function formatTime(
  seconds: number,
) {
  if (
    !Number.isFinite(seconds) ||
    seconds < 0
  ) {
    return '0:00'
  }

  const wholeSeconds =
    Math.floor(seconds)

  const minutes =
    Math.floor(
      wholeSeconds / 60,
    )

  const remainder =
    wholeSeconds % 60

  return `${minutes}:${String(
    remainder,
  ).padStart(2, '0')}`
}

export function NowPlayingScreen() {
  const insets =
    useSafeAreaInsets()

  const { width } =
    useWindowDimensions()

  const {
    currentTrack,
    source,
    isPlaying,
    isBuffering,
    playbackError,
    positionSeconds,
    durationSeconds,
    progress,
    hasPrevious,
    hasNext,
    togglePlayPause,
    previous,
    next,
    seek,
    retry,
  } = usePlayback()

  if (!currentTrack) {
    return (
      <View
        style={[
          styles.empty,
          {
            paddingBottom:
              insets.bottom +
              spacing.xl,
          },
        ]}
      >
        <Text style={styles.emptyTitle}>
          Nothing playing
        </Text>

        <Text style={styles.emptyText}>
          Choose a track from Salem-X
          to start listening.
        </Text>
      </View>
    )
  }

  const artworkSize =
    Math.min(
      width - spacing.xxl * 2,
      380,
    )

  const progressPercent =
    Math.max(
      0,
      Math.min(1, progress),
    ) * 100

  const seekByFraction = (
    fraction: number,
  ) => {
    if (durationSeconds <= 0) {
      return
    }

    void seek(
      durationSeconds *
        fraction,
    )
  }

  const sourceLabel =
    source?.title?.trim() ||
    (source?.type
      ? source.type
          .replace(/_/g, ' ')
          .replace(
            /\b\w/g,
            value =>
              value.toUpperCase(),
          )
      : 'Salem-X')

  return (
    <View
      style={[
        styles.screen,
        {
          paddingBottom:
            insets.bottom +
            spacing.lg,
        },
      ]}
    >
      <View style={styles.sourceRow}>
        <Text
          numberOfLines={1}
          style={styles.sourceLabel}
        >
          PLAYING FROM {sourceLabel}
        </Text>
      </View>

      <View style={styles.artworkArea}>
        <Artwork
          label={
            currentTrack.song_title
          }
          size={artworkSize}
          radiusValue={radius.xl}
          uri={
            currentTrack.image_url
          }
        />
      </View>

      <View style={styles.metadata}>
        <Text
          numberOfLines={2}
          style={styles.title}
        >
          {currentTrack.song_title}
        </Text>

        <Text
          numberOfLines={1}
          style={styles.artist}
        >
          {currentTrack.artist_name}
        </Text>
      </View>

      {playbackError ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>
            {playbackError}
          </Text>

          <Pressable
            accessibilityLabel="Retry playback"
            accessibilityRole="button"
            onPress={retry}
            style={({ pressed }) => [
              styles.retryButton,
              pressed &&
                styles.pressed,
            ]}
          >
            <Text style={styles.retryText}>
              Retry
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.timeline}>
        <View
          style={styles.progressTrack}
        >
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

        <View style={styles.timeRow}>
          <Text style={styles.time}>
            {formatTime(
              positionSeconds,
            )}
          </Text>

          <Text style={styles.time}>
            {formatTime(
              durationSeconds,
            )}
          </Text>
        </View>

        <View style={styles.seekRow}>
          <Pressable
            accessibilityLabel="Seek backward 10 seconds"
            accessibilityRole="button"
            onPress={() => {
              void seek(
                Math.max(
                  0,
                  positionSeconds -
                    10,
                ),
              )
            }}
            style={({ pressed }) => [
              styles.seekButton,
              pressed &&
                styles.pressed,
            ]}
          >
            <Text style={styles.seekText}>
              −10
            </Text>
          </Pressable>

          <Pressable
            accessibilityLabel="Seek to middle of track"
            accessibilityRole="button"
            onPress={() => {
              seekByFraction(0.5)
            }}
            style={({ pressed }) => [
              styles.seekButton,
              pressed &&
                styles.pressed,
            ]}
          >
            <Text style={styles.seekText}>
              50%
            </Text>
          </Pressable>

          <Pressable
            accessibilityLabel="Seek forward 10 seconds"
            accessibilityRole="button"
            onPress={() => {
              void seek(
                Math.min(
                  durationSeconds,
                  positionSeconds +
                    10,
                ),
              )
            }}
            style={({ pressed }) => [
              styles.seekButton,
              pressed &&
                styles.pressed,
            ]}
          >
            <Text style={styles.seekText}>
              +10
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable
          accessibilityLabel="Previous track"
          accessibilityRole="button"
          disabled={!hasPrevious}
          onPress={previous}
          style={({ pressed }) => [
            styles.sideControl,
            !hasPrevious &&
              styles.disabled,
            pressed &&
              hasPrevious &&
              styles.pressed,
          ]}
        >
          <Text
            style={styles.sideIcon}
          >
            |◀
          </Text>
        </Pressable>

        <Pressable
          accessibilityLabel={
            isPlaying
              ? 'Pause'
              : 'Play'
          }
          accessibilityRole="button"
          disabled={
            isBuffering ||
            Boolean(playbackError)
          }
          onPress={
            togglePlayPause
          }
          style={({ pressed }) => [
            styles.primaryControl,
            pressed &&
              styles.pressed,
          ]}
        >
          {isBuffering ? (
            <ActivityIndicator
              color={
                colors.background
              }
            />
          ) : (
            <Text
              style={
                styles.primaryIcon
              }
            >
              {isPlaying
                ? 'Ⅱ'
                : '▶'}
            </Text>
          )}
        </Pressable>

        <Pressable
          accessibilityLabel="Next track"
          accessibilityRole="button"
          disabled={!hasNext}
          onPress={next}
          style={({ pressed }) => [
            styles.sideControl,
            !hasNext &&
              styles.disabled,
            pressed &&
              hasNext &&
              styles.pressed,
          ]}
        >
          <Text
            style={styles.sideIcon}
          >
            ▶|
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles =
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor:
        colors.background,
      paddingHorizontal:
        spacing.xxl,
    },

    empty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor:
        colors.background,
      paddingHorizontal:
        spacing.xxl,
    },

    emptyTitle: {
      color:
        colors.textPrimary,
      fontSize: 22,
      fontWeight: '800',
    },

    emptyText: {
      marginTop: spacing.sm,
      color:
        colors.textSecondary,
      fontSize: 14,
      textAlign: 'center',
    },

    sourceRow: {
      minHeight: 40,
      justifyContent: 'center',
      alignItems: 'center',
    },

    sourceLabel: {
      maxWidth: '88%',
      color:
        colors.textMuted,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.1,
    },

    artworkArea: {
      flex: 1,
      minHeight: 220,
      alignItems: 'center',
      justifyContent: 'center',
    },

    metadata: {
      marginTop: spacing.lg,
    },

    title: {
      color:
        colors.textPrimary,
      fontSize: 24,
      fontWeight: '800',
      lineHeight: 30,
    },

    artist: {
      marginTop: spacing.xs,
      color:
        colors.textSecondary,
      fontSize: 16,
      fontWeight: '500',
    },

    errorCard: {
      marginTop: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor:
        colors.borderStrong,
      borderRadius:
        radius.md,
      backgroundColor:
        colors.surface,
      padding:
        spacing.md,
    },

    errorText: {
      flex: 1,
      color: colors.error,
      fontSize: 12,
    },

    retryButton: {
      marginLeft: spacing.md,
      paddingHorizontal:
        spacing.md,
      paddingVertical:
        spacing.sm,
      borderRadius:
        radius.pill,
      backgroundColor:
        colors.primaryOrange,
    },

    retryText: {
      color:
        colors.textPrimary,
      fontSize: 12,
      fontWeight: '800',
    },

    timeline: {
      marginTop: spacing.xl,
    },

    progressTrack: {
      height: 4,
      borderRadius:
        radius.pill,
      overflow: 'hidden',
      backgroundColor:
        colors.borderStrong,
    },

    progressFill: {
      height: '100%',
      borderRadius:
        radius.pill,
      backgroundColor:
        colors.primaryOrange,
    },

    timeRow: {
      marginTop: spacing.sm,
      flexDirection: 'row',
      justifyContent:
        'space-between',
    },

    time: {
      color:
        colors.textMuted,
      fontSize: 11,
      fontVariant:
        ['tabular-nums'],
    },

    seekRow: {
      marginTop: spacing.md,
      flexDirection: 'row',
      justifyContent:
        'space-between',
    },

    seekButton: {
      minWidth: 58,
      alignItems: 'center',
      paddingHorizontal:
        spacing.md,
      paddingVertical:
        spacing.sm,
      borderRadius:
        radius.pill,
      backgroundColor:
        colors.surface,
      borderWidth: 1,
      borderColor:
        colors.border,
    },

    seekText: {
      color:
        colors.textSecondary,
      fontSize: 12,
      fontWeight: '700',
    },

    controls: {
      marginTop: spacing.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent:
        'space-around',
    },

    sideControl: {
      width: 64,
      height: 64,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius:
        radius.pill,
    },

    sideIcon: {
      color:
        colors.textPrimary,
      fontSize: 24,
      fontWeight: '800',
    },

    primaryControl: {
      width: 72,
      height: 72,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius:
        radius.pill,
      backgroundColor:
        colors.primaryOrange,
    },

    primaryIcon: {
      color:
        colors.background,
      fontSize: 28,
      fontWeight: '900',
    },

    disabled: {
      opacity: 0.28,
    },

    pressed: {
      opacity: 0.62,
    },
  })
