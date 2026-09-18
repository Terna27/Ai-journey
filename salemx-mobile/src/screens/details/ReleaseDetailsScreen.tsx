import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack'
import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import { APIError } from '../../api/errors'
import { getRelease } from '../../api/releases'
import { Screen } from '../../components/layout/Screen'
import { useAuth } from '../../context/AuthContext'
import { useLikedMusic } from '../../hooks/useLikedMusic'
import { Artwork } from '../../components/music/Artwork'
import { CatalogTrackRow } from '../../components/music/CatalogTrackRow'
import { TrackActionsModal } from '../../components/music/TrackActionsModal'
import {
  ErrorState,
  LoadingState,
} from '../../components/states'
import type {
  RootStackParamList,
} from '../../navigation/types'
import {
  colors,
  radius,
  spacing,
} from '../../theme'
import type {
  ReleaseDetails,
  ReleaseType,
} from '../../types/release'
import type { MusicTrack } from '../../types/music'
import type { TrackAction } from '../../types/trackActions'

type Props =
  NativeStackScreenProps<
    RootStackParamList,
    'ReleaseDetails'
  >

function messageFromError(
  error: unknown,
) {
  if (error instanceof APIError) {
    return error.message
  }

  return 'Unable to load this release right now.'
}

function releaseTypeLabel(
  type: ReleaseType,
) {
  switch (type) {
    case 'SINGLE':
      return 'Single'

    case 'EP':
      return 'EP'

    case 'ALBUM':
      return 'Album'
  }
}

function formatReleaseDate(
  value: string | null,
) {
  if (!value) {
    return null
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return null
  }

  return date.toLocaleDateString(
    undefined,
    {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    },
  )
}

import { buildPlaybackRequest } from '../../utils/playbackRequest'
import { usePlayback } from '../../context/PlaybackContext'

export function ReleaseDetailsScreen({
  route,
  navigation,
}: Props) {
  const { play } =
    usePlayback()
  
  const {
    status,
  } = useAuth()

const { releaseID } = route.params

  const {
    status: authStatus,
  } = useAuth()

  const [
    details,
    setDetails,
  ] = useState<ReleaseDetails | null>(
    null,
  )

  const [
    loading,
    setLoading,
  ] = useState(true)

  const [
    error,
    setError,
  ] = useState('')

  const [
    errorStatus,
    setErrorStatus,
  ] = useState<number | null>(null)

  const [
    selectedTrack,
    setSelectedTrack,
  ] = useState<MusicTrack | null>(null)

  const [
    busyTrackAction,
    setBusyTrackAction,
  ] = useState<TrackAction['id'] | null>(
    null,
  )

  const [
    trackActionError,
    setTrackActionError,
  ] = useState('')

  const {
    loading: likedMusicLoading,
    isLiked,
    like,
    unlike,
  } = useLikedMusic(
    authStatus === 'authenticated',
  )

  const load = useCallback(
    async () => {
      setLoading(true)
      setError('')
      setErrorStatus(null)

      try {
        const result =
          await getRelease(
            releaseID,
          )

        setDetails(result)

        navigation.setOptions({
          title:
            result.release.title,
        })
      } catch (loadError) {
        setError(
          messageFromError(
            loadError,
          ),
        )

        setErrorStatus(
          loadError instanceof APIError
            ? loadError.status
            : null,
        )
      } finally {
        setLoading(false)
      }
    },
    [
      navigation,
      releaseID,
    ],
  )

  useEffect(() => {
    void load()
  }, [load])

  if (
    loading &&
    details === null
  ) {
    return (
      <Screen>
        <LoadingState
          message="Loading release..."
        />
      </Screen>
    )
  }

  if (
    error &&
    details === null
  ) {
    const notFound =
      errorStatus === 404

    return (
      <Screen>
        <ErrorState
          title={
            notFound
              ? 'Release not found'
              : 'Release unavailable'
          }
          message={
            notFound
              ? 'This release may have been removed or is no longer public.'
              : error
          }
          onRetry={
            notFound
              ? undefined
              : () => {
                  void load()
                }
          }
        />
      </Screen>
    )
  }

  if (!details) {
    return null
  }

  const {
    release,
    tracks,
  } = details

  const artistName =
    tracks[0]?.artist_name?.trim() ||
    null

  const formattedDate =
    formatReleaseDate(
      release.release_date,
    )

  const trackCountLabel =
    tracks.length === 1
      ? '1 track'
      : `${tracks.length} tracks`

  const buildReleasePlaybackRequest = (
    track: MusicTrack,
  ) =>
    buildPlaybackRequest({
      track,
      queue: tracks,
      source: {
        type: 'release',
        id: release.id,
        title: release.title,
      },
    })

  const selectedTrackIsLiked =
    selectedTrack !== null
      ? isLiked(selectedTrack.id)
      : false

  const selectedTrackActions: TrackAction[] =
    selectedTrack === null
      ? []
      : [
          ...(authStatus ===
            'authenticated' &&
          !likedMusicLoading
            ? [
                selectedTrackIsLiked
                  ? {
                      id: 'unlike' as const,
                      label:
                        'Remove from Liked Songs',
                    }
                  : {
                      id: 'like' as const,
                      label:
                        'Add to Liked Songs',
                    },
              ]
            : []),
          ...(selectedTrack.artist_id != null
            ? [
                {
                  id: 'view-artist' as const,
                  label: 'View artist',
                },
              ]
            : []),
        ]

  const handleTrackAction = async (
    action: TrackAction,
    track: MusicTrack,
  ) => {
    if (busyTrackAction !== null) {
      return
    }

    setTrackActionError('')

    if (action.id === 'like') {
      setBusyTrackAction('like')

      try {
        await like(track.id)
        setSelectedTrack(null)
      } catch (actionError) {
        setTrackActionError(
          actionError instanceof Error
            ? actionError.message
            : 'Unable to like this track.',
        )
      } finally {
        setBusyTrackAction(null)
      }

      return
    }

    if (action.id === 'unlike') {
      setBusyTrackAction('unlike')

      try {
        await unlike(track.id)
        setSelectedTrack(null)
      } catch (actionError) {
        setTrackActionError(
          actionError instanceof Error
            ? actionError.message
            : 'Unable to update this track.',
        )
      } finally {
        setBusyTrackAction(null)
      }

      return
    }

    if (
      action.id === 'view-artist' &&
      track.artist_id !== null
    ) {
      setSelectedTrack(null)

      navigation.push(
        'ArtistDetails',
        {
          artistID: track.artist_id,
        },
      )
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Artwork
          uri={
            release.cover_image_url
          }
          label={`${release.title} cover`}
          size={220}
          radiusValue={radius.md}
        />

        <Text style={styles.type}>
          {releaseTypeLabel(
            release.release_type,
          )}
        </Text>

        <Text style={styles.title}>
          {release.title}
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            artistName
              ? `View ${artistName}`
              : 'View artist'
          }
          onPress={() => {
            navigation.push(
              'ArtistDetails',
              {
                artistID:
                  release.artist_id,
              },
            )
          }}
          style={({ pressed }) => [
            styles.artistButton,
            pressed &&
              styles.pressed,
          ]}
        >
          <Text style={styles.artist}>
            {artistName ??
              'View artist'}
          </Text>
        </Pressable>

        <View style={styles.metadata}>
          <Text style={styles.meta}>
            {trackCountLabel}
          </Text>

          {formattedDate ? (
            <>
              <View
                style={styles.metaDot}
              />

              <Text
                style={styles.meta}
              >
                {formattedDate}
              </Text>
            </>
          ) : null}
        </View>

        {release.description ? (
          <Text
            style={styles.description}
          >
            {release.description}
          </Text>
        ) : null}
      </View>

      <View style={styles.section}>
        <View
          style={styles.sectionHeading}
        >
          <Text
            style={styles.sectionTitle}
          >
            Tracks
          </Text>

          <Text
            style={styles.sectionMeta}
          >
            {trackCountLabel}
          </Text>
        </View>

        {tracks.length > 0 ? (
          <View
            style={styles.trackList}
          >
            {tracks.map(
              (track, index) => (
                <CatalogTrackRow
                  key={track.id}
                  track={track}
                  index={index + 1}
                  showArtist={false}
                  onPress={() => {
                    if (
                      status !==
                      'authenticated'
                    ) {
                      navigation.navigate(
                        'LoginGate',
                        {
                          message:
                            'Sign in to play music on Salem-X.',
                        },
                      )
                      return
                    }

                    play(
                      buildReleasePlaybackRequest(
                        track,
                      ),
                    )
                  }}
                  onMorePress={() => {
                    setTrackActionError('')
                    setSelectedTrack(track)
                  }}
                />
              ),
            )}
          </View>
        ) : (
          <View style={styles.emptyBox}>
            <Text
              style={styles.emptyTitle}
            >
              No tracks available
            </Text>

            <Text
              style={styles.empty}
            >
              This release does not have
              any public tracks yet.
            </Text>
          </View>
        )}
      </View>

      <TrackActionsModal
        visible={selectedTrack !== null}
        track={selectedTrack}
        actions={selectedTrackActions}
        busyAction={busyTrackAction}
        error={trackActionError}
        onAction={(action, track) => {
          void handleTrackAction(
            action,
            track,
          )
        }}
        onClose={() => {
          setTrackActionError('')
          setSelectedTrack(null)
        }}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    marginBottom:
      spacing.xxxl,
  },

  type: {
    marginTop: spacing.md,
    color:
      colors.primaryOrange,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },

  title: {
    color:
      colors.textPrimary,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    textAlign: 'center',
  },

  artistButton: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal:
      spacing.md,
    paddingVertical:
      spacing.xs,
    borderRadius:
      radius.pill,
  },

  artist: {
    color:
      colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },

  pressed: {
    opacity: 0.65,
  },

  metadata: {
    minHeight: 24,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },

  meta: {
    color:
      colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },

  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor:
      colors.textMuted,
  },

  description: {
    marginTop: spacing.md,
    maxWidth: 560,
    color:
      colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },

  section: {
    gap: spacing.md,
    marginBottom:
      spacing.xxxl,
  },

  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent:
      'space-between',
  },

  sectionTitle: {
    color:
      colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },

  sectionMeta: {
    color:
      colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },

  trackList: {
    borderTopWidth: 1,
    borderTopColor:
      colors.border,
  },

  emptyBox: {
    padding: spacing.xl,
    borderWidth: 1,
    borderColor:
      colors.border,
    borderRadius:
      radius.md,
    backgroundColor:
      colors.surfaceSoft,
  },

  emptyTitle: {
    color:
      colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },

  empty: {
    marginTop: spacing.xs,
    color:
      colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
})
