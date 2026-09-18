import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio'

import type {
  MusicTrack,
} from '../types/music'
import type {
  PlaybackRequest,
  PlaybackSource,
} from '../types/playback'
import {
  useAuth,
} from './AuthContext'

type PlaybackContextValue = {
  currentTrack: MusicTrack | null
  queue: MusicTrack[]
  currentIndex: number
  source: PlaybackSource | null

  isLoaded: boolean
  isPlaying: boolean
  isBuffering: boolean
  playbackError: string | null
  positionSeconds: number
  durationSeconds: number
  progress: number

  hasPrevious: boolean
  hasNext: boolean

  play: (
    request: PlaybackRequest,
  ) => void

  resume: () => void
  pause: () => void
  togglePlayPause: () => void

  seek: (
    seconds: number,
  ) => Promise<void>

  previous: () => void
  next: () => void
  retry: () => void

  clear: () => void
}

const PlaybackContext =
  createContext<PlaybackContextValue | null>(
    null,
  )

function normalizePlaybackRequest(
  request: PlaybackRequest,
): PlaybackRequest {
  const requestedQueue =
    request.queue.length > 0
      ? [...request.queue]
      : [request.track]

  const requestedIndex =
    Number.isInteger(
      request.startIndex,
    ) &&
    request.startIndex >= 0 &&
    request.startIndex <
      requestedQueue.length
      ? request.startIndex
      : -1

  if (
    requestedIndex >= 0 &&
    requestedQueue[
      requestedIndex
    ]?.id === request.track.id
  ) {
    return {
      ...request,
      queue: requestedQueue,
      startIndex: requestedIndex,
    }
  }

  const trackIndex =
    requestedQueue.findIndex(
      candidate =>
        candidate.id ===
        request.track.id,
    )

  if (trackIndex >= 0) {
    return {
      ...request,
      queue: requestedQueue,
      startIndex: trackIndex,
    }
  }

  return {
    ...request,
    queue: [request.track],
    startIndex: 0,
  }
}

export function PlaybackProvider({
  children,
}: PropsWithChildren) {
  const {
    status: authStatus,
  } = useAuth()

  const previousAuthStatusRef =
    useRef(authStatus)
  /*
   * One player instance for the authenticated application
   * shell. The provider survives screen navigation, so music
   * playback will not belong to Artist, Release, Search, etc.
   *
   * No source is loaded initially.
   */
  const player =
    useAudioPlayer(null, {
      updateInterval: 500,
    })

  const playerStatus =
    useAudioPlayerStatus(player)

  /*
   * Salem-X owns one audible music session.
   *
   * doNotMix requests normal media audio focus on Android,
   * allowing the OS to coordinate interruptions such as
   * phone calls and playback from other media applications.
   *
   * Background capability is configured here so this same
   * player can later become the M10 lock-screen/background
   * player without introducing a second music session.
   *
   * Artist hero video is a visual layer only. It must remain
   * muted and must never configure or own this audio session.
   */
  useEffect(() => {
    let cancelled = false

    const configureAudioSession =
      async () => {
        try {
          await setAudioModeAsync({
            playsInSilentMode: true,
            shouldPlayInBackground: true,
            interruptionMode:
              'doNotMix',
            shouldRouteThroughEarpiece:
              false,
          })
        } catch (error) {
          if (cancelled) {
            return
          }

          const message =
            error instanceof Error
              ? error.message
              : 'Unable to configure audio playback.'

          setLocalPlaybackError(
            message,
          )
        }
      }

    void configureAudioSession()

    return () => {
      cancelled = true
    }
  }, [])

  const [currentTrack, setCurrentTrack] =
    useState<MusicTrack | null>(null)

  const [queue, setQueue] =
    useState<MusicTrack[]>([])

  const [currentIndex, setCurrentIndex] =
    useState(-1)

  const [source, setSource] =
    useState<PlaybackSource | null>(null)

  const [
    localPlaybackError,
    setLocalPlaybackError,
  ] = useState<string | null>(null)

  /*
   * Detect the false -> true edge of didJustFinish.
   *
   * Expo Audio can leave didJustFinish=true across more
   * than one status update. Tracking the boolean edge
   * prevents a completed source from advancing the queue
   * more than once.
   */
  const previousDidJustFinishRef =
    useRef(false)

  const loadTrack =
    useCallback(
      (
        track: MusicTrack,
      ) => {
        const audioURL =
          track.audio_url.trim()

        if (!audioURL) {
          const message =
            'This track does not have a playable audio source.'

          setLocalPlaybackError(
            message,
          )

          throw new Error(
            message,
          )
        }

        /*
         * A new source is also a new recovery attempt.
         * Expo Audio's native error remains available through
         * playerStatus.error.
         */
        setLocalPlaybackError(null)


        try {
          player.replace({
            uri: audioURL,
          })

          player.play()
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : 'Unable to start audio playback.'

          setLocalPlaybackError(
            message,
          )

          throw error
        }
      },
      [player],
    )

  const play =
    useCallback(
      (
        request: PlaybackRequest,
      ) => {
        const normalized =
          normalizePlaybackRequest(
            request,
          )

        /*
         * Validate the selected source before committing the
         * contextual playback state.
         */
        if (
          !normalized.track.audio_url.trim()
        ) {
          setLocalPlaybackError(
            'This track does not have a playable audio source.',
          )
          return
        }

        /*
         * Update the Salem-X playback session before handing
         * the media source to the native player. The request
         * already contains a validated contextual start index
         * from buildPlaybackRequest().
         */
        setCurrentTrack(
          normalized.track,
        )

        setQueue([
          ...normalized.queue,
        ])

        setCurrentIndex(
          normalized.startIndex,
        )

        setSource({
          ...normalized.source,
        })

        loadTrack(
          normalized.track,
        )
      },
      [loadTrack],
    )

  const playQueueIndex =
    useCallback(
      (
        index: number,
      ) => {
        if (
          index < 0 ||
          index >= queue.length
        ) {
          return
        }

        const track =
          queue[index]

        if (!track) {
          return
        }

        if (!track.audio_url.trim()) {
          setLocalPlaybackError(
            'This track does not have a playable audio source.',
          )
          return
        }

        setCurrentTrack(track)
        setCurrentIndex(index)

        loadTrack(track)
      },
      [
        loadTrack,
        queue,
      ],
    )

  useEffect(() => {
    if (
      playerStatus.playing &&
      !playerStatus.error
    ) {
      setLocalPlaybackError(
        null,
      )
    }
  }, [
    playerStatus.error,
    playerStatus.playing,
  ])

  const resume =
    useCallback(() => {
      if (!currentTrack) {
        return
      }

      player.play()
    }, [
      currentTrack,
      player,
    ])

  const pause =
    useCallback(() => {
      player.pause()
    }, [player])

  const togglePlayPause =
    useCallback(() => {
      if (!currentTrack) {
        return
      }

      if (playerStatus.playing) {
        player.pause()
        return
      }

      player.play()
    }, [
      currentTrack,
      player,
      playerStatus.playing,
    ])

  const seek =
    useCallback(
      async (
        seconds: number,
      ) => {
        if (
          !currentTrack ||
          !Number.isFinite(seconds)
        ) {
          return
        }

        const safeDuration =
          Number.isFinite(
            playerStatus.duration,
          )
            ? Math.max(
                0,
                playerStatus.duration,
              )
            : 0

        const targetSeconds =
          safeDuration > 0
            ? Math.min(
                safeDuration,
                Math.max(
                  0,
                  seconds,
                ),
              )
            : Math.max(
                0,
                seconds,
              )

        await player.seekTo(
          targetSeconds,
        )
      },
      [
        currentTrack,
        player,
        playerStatus.duration,
      ],
    )

  const previous =
    useCallback(() => {
      if (
        currentIndex <= 0
      ) {
        return
      }

      playQueueIndex(
        currentIndex - 1,
      )
    }, [
      currentIndex,
      playQueueIndex,
    ])

  const next =
    useCallback(() => {
      if (
        currentIndex < 0 ||
        currentIndex >=
          queue.length - 1
      ) {
        return
      }

      playQueueIndex(
        currentIndex + 1,
      )
    }, [
      currentIndex,
      playQueueIndex,
      queue.length,
    ])

  const retry =
    useCallback(() => {
      if (!currentTrack) {
        return
      }

      loadTrack(
        currentTrack,
      )
    }, [
      currentTrack,
      loadTrack,
    ])

  const clear =
    useCallback(() => {
      previousDidJustFinishRef.current =
        false

      player.pause()
      player.replace(null)

      setCurrentTrack(null)
      setQueue([])
      setCurrentIndex(-1)
      setSource(null)
      setLocalPlaybackError(null)
    }, [player])

  useEffect(() => {
    const didJustFinish =
      playerStatus.didJustFinish

    const justFinished =
      didJustFinish &&
      !previousDidJustFinishRef.current

    previousDidJustFinishRef.current =
      didJustFinish

    if (
      !justFinished ||
      !currentTrack
    ) {
      return
    }

    const nextIndex =
      currentIndex + 1

    if (
      nextIndex >= 0 &&
      nextIndex < queue.length
    ) {
      playQueueIndex(
        nextIndex,
      )
    }
  }, [
    currentIndex,
    currentTrack,
    playQueueIndex,
    playerStatus.didJustFinish,
    queue.length,
  ])

  const playbackError =
    localPlaybackError ??
    playerStatus.error ??
    null

  const hasPrevious =
    currentIndex > 0

  const hasNext =
    currentIndex >= 0 &&
    currentIndex <
      queue.length - 1

  const positionSeconds =
    Number.isFinite(
      playerStatus.currentTime,
    )
      ? Math.max(
          0,
          playerStatus.currentTime,
        )
      : 0

  const durationSeconds =
    Number.isFinite(
      playerStatus.duration,
    )
      ? Math.max(
          0,
          playerStatus.duration,
        )
      : 0

  const progress =
    durationSeconds > 0
      ? Math.min(
          1,
          Math.max(
            0,
            positionSeconds /
              durationSeconds,
          ),
        )
      : 0

  useEffect(() => {
    const previousStatus =
      previousAuthStatusRef.current

    previousAuthStatusRef.current =
      authStatus

    if (
      previousStatus ===
        'authenticated' &&
      authStatus ===
        'unauthenticated'
    ) {
      clear()
    }
  }, [
    authStatus,
    clear,
  ])

  const value =
    useMemo<PlaybackContextValue>(
      () => ({
        currentTrack,
        queue,
        currentIndex,
        source,

        isLoaded:
          playerStatus.isLoaded,

        isPlaying:
          playerStatus.playing,

        isBuffering:
          playerStatus.isBuffering,

        playbackError,

        positionSeconds,
        durationSeconds,
        progress,

        hasPrevious,
        hasNext,

        play,
        resume,
        pause,
        togglePlayPause,
        seek,
        previous,
        next,
        retry,
        clear,
      }),
      [
        currentTrack,
        queue,
        currentIndex,
        source,
        playerStatus.isLoaded,
        playerStatus.playing,
        playerStatus.isBuffering,
        playbackError,
        positionSeconds,
        durationSeconds,
        progress,
        hasPrevious,
        hasNext,
        play,
        resume,
        pause,
        togglePlayPause,
        seek,
        previous,
        next,
        retry,
        clear,
      ],
    )

  return (
    <PlaybackContext.Provider
      value={value}
    >
      {children}
    </PlaybackContext.Provider>
  )
}

export function usePlayback() {
  const context =
    useContext(PlaybackContext)

  if (!context) {
    throw new Error(
      'usePlayback must be used within PlaybackProvider',
    )
  }

  return context
}
