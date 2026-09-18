import type {
  ReactNode,
} from 'react'

import {
  Image,
  StyleSheet,
  View,
} from 'react-native'

import type {
  StyleProp,
  ViewStyle,
} from 'react-native'

import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  useIsFocused,
} from '@react-navigation/native'

import {
  useEventListener,
} from 'expo'

import {
  VideoView,
  useVideoPlayer,
} from 'expo-video'

import {
  LinearGradient,
} from 'expo-linear-gradient'

import {
  colors,
} from '../../theme'

type ArtistHeroMediaProps = {
  videoURL?: string | null
  posterURL?: string | null
  fallbackImageURL?: string | null
  accessibilityLabel: string
  height: number
  radiusValue: number
  style?: StyleProp<ViewStyle>
  children?: ReactNode
  bordered?: boolean
  onPlaybackEnd?: () => void
  onPlaybackError?: () => void
}

export function ArtistHeroMedia({
  videoURL,
  posterURL,
  fallbackImageURL,
  accessibilityLabel,
  height,
  radiusValue,
  style,
  children,
  bordered = false,
  onPlaybackEnd,
  onPlaybackError,
}: ArtistHeroMediaProps) {
  const isFocused =
    useIsFocused()

  const normalizedVideoURL =
    videoURL?.trim() || null

  const imageURL =
    posterURL?.trim() ||
    fallbackImageURL?.trim() ||
    null

  const [
    videoReady,
    setVideoReady,
  ] = useState(false)

  const playbackFailureHandledRef =
    useRef(false)

  const player =
    useVideoPlayer(
      normalizedVideoURL,
      instance => {
        instance.muted = true
      },
    )

  useEffect(() => {
    player.loop =
      onPlaybackEnd == null
  }, [
    onPlaybackEnd,
    player,
  ])

  useEventListener(
    player,
    'playToEnd',
    () => {
      onPlaybackEnd?.()
    },
  )

  useEventListener(
    player,
    'statusChange',
    ({ error }) => {
      if (
        !error ||
        playbackFailureHandledRef.current
      ) {
        return
      }

      playbackFailureHandledRef.current =
        true

      onPlaybackError?.()
    },
  )

  useEffect(() => {
    setVideoReady(false)

    playbackFailureHandledRef.current =
      false
  }, [normalizedVideoURL])

  useEffect(() => {
    player.muted = true

    if (
      normalizedVideoURL &&
      isFocused
    ) {
      player.play()
      return
    }

    player.pause()
  }, [
    isFocused,
    normalizedVideoURL,
    player,
  ])

  return (
    <View
      accessibilityLabel={
        accessibilityLabel
      }
      style={[
        styles.root,
        {
          minHeight: height,
          borderRadius:
            radiusValue,
        },
        bordered &&
          styles.bordered,
        style,
      ]}
    >
      {imageURL ? (
        <Image
          source={{
            uri: imageURL,
          }}
          resizeMode="cover"
          style={
            StyleSheet.absoluteFill
          }
        />
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.emptyBackground,
          ]}
        />
      )}

      {normalizedVideoURL ? (
        <VideoView
          player={player}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={
            false
          }
          onFirstFrameRender={() => {
            setVideoReady(true)
          }}
          style={[
            StyleSheet.absoluteFill,
            {
              opacity:
                videoReady
                  ? 1
                  : 0,
            },
          ]}
        />
      ) : null}

      {/* Subtle side vignette. */}
      <LinearGradient
        pointerEvents="none"
        start={{
          x: 0,
          y: 0.5,
        }}
        end={{
          x: 1,
          y: 0.5,
        }}
        colors={[
          'rgba(11,11,13,0.48)',
          'rgba(11,11,13,0.04)',
          'rgba(11,11,13,0.04)',
          'rgba(11,11,13,0.48)',
        ]}
        locations={[
          0,
          0.22,
          0.78,
          1,
        ]}
        style={
          StyleSheet.absoluteFill
        }
      />

      {/* Fade the lower video edge into Salem-X background. */}
      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(11,11,13,0)',
          'rgba(11,11,13,0.18)',
          'rgba(11,11,13,0.68)',
          colors.background,
        ]}
        locations={[
          0,
          0.42,
          0.76,
          1,
        ]}
        style={
          styles.bottomFade
        }
      />

      {children}
    </View>
  )
}

const styles =
  StyleSheet.create({
    root: {
      position: 'relative',
      overflow: 'hidden',
      backgroundColor:
        colors.surface,
    },

    bordered: {
      borderWidth: 1,
      borderColor:
        colors.border,
    },

    emptyBackground: {
      backgroundColor:
        colors.surfaceElevated,
    },

    bottomFade: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: '62%',
    },
  })
