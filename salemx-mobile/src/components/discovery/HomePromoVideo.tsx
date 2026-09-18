import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  useEffect,
  useState,
} from 'react'

import {
  useIsFocused,
} from '@react-navigation/native'

import {
  LinearGradient,
} from 'expo-linear-gradient'

import {
  VideoView,
  useVideoPlayer,
} from 'expo-video'

import {
  colors,
  radius,
  spacing,
} from '../../theme'

import type {
  HomePromotion,
} from '../../types/homePromotion'

type Props = {
  promotion: HomePromotion
  onPress?: () => void
  onRequestAudiblePlayback?: () => void
}

export function HomePromoVideo({
  promotion,
  onPress,
  onRequestAudiblePlayback,
}: Props) {
  const isFocused =
    useIsFocused()

  const [
    muted,
    setMuted,
  ] = useState(true)

  const videoURL =
    promotion.video_url
      ?.trim() || null

  const player =
    useVideoPlayer(
      videoURL,
      instance => {
        instance.loop = true
        instance.muted = true
      },
    )

  useEffect(() => {
    player.muted = muted

    if (
      isFocused &&
      videoURL
    ) {
      player.play()
      return
    }

    player.pause()
  }, [
    isFocused,
    muted,
    player,
    videoURL,
  ])

  useEffect(() => {
    if (!isFocused) {
      setMuted(true)
    }
  }, [isFocused])

  function toggleAudio() {
    const nextMuted =
      !muted

    if (!nextMuted) {
      onRequestAudiblePlayback?.()
    }

    setMuted(nextMuted)
  }

  return (
    <Pressable
      accessibilityRole={
        onPress
          ? 'button'
          : undefined
      }
      accessibilityLabel={
        promotion.title
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        pressed &&
          onPress &&
          styles.pressed,
      ]}
    >
      {videoURL ? (
        <VideoView
          player={player}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={
            false
          }
          style={
            StyleSheet.absoluteFill
          }
        />
      ) : null}

      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(0,0,0,0.08)',
          'rgba(0,0,0,0.18)',
          'rgba(0,0,0,0.82)',
          colors.background,
        ]}
        locations={[
          0,
          0.4,
          0.82,
          1,
        ]}
        style={
          StyleSheet.absoluteFill
        }
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          muted
            ? 'Unmute promotion'
            : 'Mute promotion'
        }
        onPress={event => {
          event.stopPropagation()
          toggleAudio()
        }}
        hitSlop={10}
        style={({ pressed }) => [
          styles.audioButton,
          pressed &&
            styles.audioPressed,
        ]}
      >
        <Text style={styles.audioIcon}>
          {muted ? '🔇' : '🔊'}
        </Text>
      </Pressable>

      <View
        pointerEvents="none"
        style={styles.content}
      >
        <Text
          numberOfLines={1}
          style={styles.eyebrow}
        >
          {promotion.content_type ===
          'PODCAST'
            ? 'PODCAST'
            : promotion.content_type ===
                'UPCOMING_PODCAST'
              ? 'UPCOMING PODCAST'
              : promotion.content_type ===
                  'PODCAST_AD'
                ? 'PODCAST PROMOTION'
                : 'FEATURED PROMOTION'}
        </Text>

        <Text
          numberOfLines={2}
          style={styles.title}
        >
          {promotion.title}
        </Text>

        {promotion.subtitle ? (
          <Text
            numberOfLines={2}
            style={styles.subtitle}
          >
            {promotion.subtitle}
          </Text>
        ) : null}

        {promotion.cta_label ? (
          <View style={styles.cta}>
            <Text
              style={styles.ctaText}
            >
              {promotion.cta_label}
            </Text>

            <Text
              style={styles.ctaArrow}
            >
              ›
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  )
}

const styles =
  StyleSheet.create({
    card: {
      position: 'relative',
      overflow: 'hidden',
      minHeight: 198,
      marginTop:
        spacing.xl,
      marginBottom:
        spacing.xl,
      borderRadius:
        radius.xl,
      borderWidth: 1,
      borderColor:
        'rgba(255,255,255,0.06)',
      backgroundColor:
        colors.surface,

      shadowColor: '#000000',
      shadowOffset: {
        width: 0,
        height: 10,
      },
      shadowOpacity: 0.45,
      shadowRadius: 18,
      elevation: 9,
    },

    content: {
      flex: 1,
      justifyContent: 'flex-end',
      padding: spacing.lg,
      paddingRight: 70,
    },

    eyebrow: {
      color:
        colors.primaryOrange,
      fontSize: 9,
      fontWeight: '900',
      letterSpacing: 1.3,
    },

    title: {
      marginTop: 4,
      color:
        colors.textPrimary,
      fontSize: 24,
      lineHeight: 28,
      fontWeight: '900',
    },

    subtitle: {
      marginTop: 4,
      color:
        colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
    },

    cta: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop:
        spacing.sm,
    },

    ctaText: {
      color:
        colors.textPrimary,
      fontSize: 11,
      fontWeight: '800',
    },

    ctaArrow: {
      color:
        colors.primaryOrange,
      fontSize: 18,
      lineHeight: 18,
    },

    audioButton: {
      position: 'absolute',
      top: spacing.md,
      right: spacing.md,
      zIndex: 5,
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius:
        radius.pill,
      backgroundColor:
        'rgba(0,0,0,0.72)',
      borderWidth: 1,
      borderColor:
        'rgba(255,255,255,0.14)',
    },

    audioIcon: {
      fontSize: 17,
    },

    audioPressed: {
      opacity: 0.65,
    },

    pressed: {
      opacity: 0.94,
    },
  })
