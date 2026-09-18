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

import {
  followArtist,
  getArtistFollowerCount,
  getArtistFollowStatus,
  getArtistProfile,
  unfollowArtist,
} from '../../api/artists'
import { getArtistReleases } from '../../api/releases'
import { APIError } from '../../api/errors'
import { Artwork } from '../../components/music/Artwork'
import { ArtistHeroMedia } from '../../components/media/ArtistHeroMedia'
import { ReleaseCard } from '../../components/music/ReleaseCard'
import { CatalogTrackRow } from '../../components/music/CatalogTrackRow'
import { TrackActionsModal } from '../../components/music/TrackActionsModal'
import { Screen } from '../../components/layout/Screen'
import { useAuth } from '../../context/AuthContext'
import { useLikedMusic } from '../../hooks/useLikedMusic'
import {
  ErrorState,
  LoadingState,
} from '../../components/states'
import {
  colors,
  radius,
  spacing,
} from '../../theme'
import type {
  ArtistProfile,
} from '../../types/artist'
import type {
  SearchRelease,
} from '../../types/release'
import type {
  RootStackParamList,
} from '../../navigation/types'
import type { MusicTrack } from '../../types/music'
import type { TrackAction } from '../../types/trackActions'

type Props =
  NativeStackScreenProps<
    RootStackParamList,
    'ArtistDetails'
  >

function messageFromError(
  error: unknown,
) {
  if (error instanceof APIError) {
    return error.message
  }

  return 'Unable to load this artist right now.'
}

import { buildPlaybackRequest } from '../../utils/playbackRequest'
import { usePlayback } from '../../context/PlaybackContext'

export function ArtistDetailsScreen({
  route,
  navigation,
}: Props) {
  const { play } =
    usePlayback()
  const { artistID } = route.params

  const {
    status: authStatus,
    artist: currentArtist,
  } = useAuth()

  const [
    profile,
    setProfile,
  ] = useState<ArtistProfile | null>(
    null,
  )

  const [
    releases,
    setReleases,
  ] = useState<SearchRelease[]>([])

  const [
    releasesError,
    setReleasesError,
  ] = useState('')

  const [
    followerCount,
    setFollowerCount,
  ] = useState<number | null>(null)

  const [
    isFollowing,
    setIsFollowing,
  ] = useState(false)

  const [
    followLoading,
    setFollowLoading,
  ] = useState(false)

  const [
    followError,
    setFollowError,
  ] = useState('')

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

  const loadFollowData = useCallback(
    async () => {
      setFollowError('')

      try {
        if (
          authStatus === 'authenticated'
        ) {
          const result =
            await getArtistFollowStatus(
              artistID,
            )

          setIsFollowing(
            result.is_following,
          )
          setFollowerCount(
            result.follower_count,
          )
          return
        }

        const result =
          await getArtistFollowerCount(
            artistID,
          )

        setIsFollowing(false)
        setFollowerCount(
          result.follower_count,
        )
      } catch (loadError) {
        try {
          const result =
            await getArtistFollowerCount(
              artistID,
            )

          setFollowerCount(
            result.follower_count,
          )
        } catch {
          // Artist profile remains usable even
          // when follower metadata is unavailable.
        }

        if (
          authStatus === 'authenticated'
        ) {
          setFollowError(
            messageFromError(loadError),
          )
        }
      }
    },
    [
      artistID,
      authStatus,
    ],
  )

  const load = useCallback(
    async () => {
      setLoading(true)
      setError('')
      setErrorStatus(null)
      setReleasesError('')

      try {
        const artistProfile =
          await getArtistProfile(
            artistID,
          )

        setProfile(artistProfile)

        navigation.setOptions({
          title:
            artistProfile.artist.name,
        })

        try {
          const artistReleases =
            await getArtistReleases(
              artistID,
            )

          setReleases(
            artistReleases,
          )
        } catch (releaseError) {
          setReleasesError(
            messageFromError(
              releaseError,
            ),
          )
        }
      } catch (loadError) {
        setError(
          messageFromError(loadError),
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
      artistID,
      navigation,
    ],
  )

  useEffect(() => {
    if (authStatus === 'restoring') {
      return
    }

    void loadFollowData()
  }, [
    authStatus,
    loadFollowData,
  ])

  useEffect(() => {
    void load()
  }, [load])

  const isOwnArtist =
    currentArtist?.id === artistID

  const handleFollowToggle =
    async () => {
      if (
        authStatus !==
          'authenticated' ||
        isOwnArtist ||
        followLoading
      ) {
        return
      }

      setFollowLoading(true)
      setFollowError('')

      try {
        const result =
          isFollowing
            ? await unfollowArtist(
                artistID,
              )
            : await followArtist(
                artistID,
              )

        setIsFollowing(
          result.is_following,
        )
        setFollowerCount(
          result.follower_count,
        )
      } catch (toggleError) {
        setFollowError(
          messageFromError(toggleError),
        )
      } finally {
        setFollowLoading(false)
      }
    }

  if (
    loading &&
    profile === null
  ) {
    return (
      <Screen>
        <LoadingState
          message="Loading artist..."
        />
      </Screen>
    )
  }

  if (
    error &&
    profile === null
  ) {
    const notFound =
      errorStatus === 404

    return (
      <Screen>
        <ErrorState
          title={
            notFound
              ? 'Artist not found'
              : 'Artist unavailable'
          }
          message={
            notFound
              ? 'This artist may have been removed or is no longer public.'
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

  if (!profile) {
    return null
  }

  const { artist, tracks } =
    profile

  const heroVideoURL =
    artist.hero_video_url?.trim() ||
    null

  const heroPosterURL =
    artist.hero_video_poster_url?.trim() ||
    artist.profile_image_url?.trim() ||
    null

  const buildArtistPlaybackRequest = (
    track: MusicTrack,
  ) =>
    buildPlaybackRequest({
      track,
      queue: tracks,
      source: {
        type: 'artist',
        id: artist.id,
        title: artist.name,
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
          ...(selectedTrack.release_id != null
            ? [
                {
                  id: 'view-release' as const,
                  label: 'View release',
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
      action.id === 'view-release' &&
      track.release_id !== null
    ) {
      setSelectedTrack(null)

      navigation.push(
        'ReleaseDetails',
        {
          releaseID: track.release_id,
        },
      )
    }
  }

  return (
    <Screen>
      {heroVideoURL ||
      heroPosterURL ? (
        <ArtistHeroMedia
          videoURL={
            heroVideoURL
          }
          posterURL={
            artist.hero_video_poster_url
          }
          fallbackImageURL={
            artist.profile_image_url
          }
          accessibilityLabel={
            `${artist.name} hero video`
          }
          height={210}
          radiusValue={radius.xl}
          style={
            styles.heroMedia
          }
        />
      ) : null}

      <View style={styles.identity}>
        <Artwork
          uri={
            artist.profile_image_url
          }
          label={`${artist.name} profile`}
          size={104}
          radiusValue={52}
        />

        <Text
          style={styles.artistName}
        >
          {artist.name}
        </Text>

        {artist.bio ? (
          <Text style={styles.bio}>
            {artist.bio}
          </Text>
        ) : null}

        {followerCount !== null ? (
          <Text
            style={styles.followerCount}
          >
            {followerCount.toLocaleString()}{' '}
            {followerCount === 1
              ? 'follower'
              : 'followers'}
          </Text>
        ) : null}

        {authStatus ===
          'authenticated' &&
        !isOwnArtist ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isFollowing
                ? `Unfollow ${artist.name}`
                : `Follow ${artist.name}`
            }
            disabled={followLoading}
            onPress={() => {
              void handleFollowToggle()
            }}
            style={({ pressed }) => [
              styles.followButton,
              isFollowing &&
                styles.followingButton,
              (pressed ||
                followLoading) &&
                styles.followButtonPressed,
            ]}
          >
            <Text
              style={[
                styles.followButtonText,
                isFollowing &&
                  styles.followingButtonText,
              ]}
            >
              {followLoading
                ? 'Updating...'
                : isFollowing
                  ? 'Following'
                  : 'Follow'}
            </Text>
          </Pressable>
        ) : null}

        {followError ? (
          <Text
            accessibilityRole="alert"
            style={styles.followError}
          >
            {followError}
          </Text>
        ) : null}
      </View>

      {tracks.length > 0 ? (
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
              {tracks.length === 1
                ? '1 track'
                : `${tracks.length} tracks`}
            </Text>
          </View>

          <View style={styles.trackList}>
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
                      buildArtistPlaybackRequest(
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
        </View>
      ) : null}

      {releasesError ? (
        <View style={styles.section}>
          <ErrorState
            title="Releases unavailable"
            message={
              'The artist profile loaded, but the discography could not be loaded.'
            }
            retryLabel="Retry releases"
            onRetry={() => {
              void (async () => {
                setReleasesError('')

                try {
                  const result =
                    await getArtistReleases(
                      artistID,
                    )

                  setReleases(result)
                } catch (releaseError) {
                  setReleasesError(
                    messageFromError(
                      releaseError,
                    ),
                  )
                }
              })()
            }}
          />
        </View>
      ) : null}

      {releases.length > 0 ? (
        <View style={styles.section}>
          <Text
            style={styles.sectionTitle}
          >
            Releases
          </Text>

          <View style={styles.row}>
            {releases.map(
              (release) => (
                <ReleaseCard
                  key={release.id}
                  release={release}
                  onPress={() => {
                    navigation.push(
                      'ReleaseDetails',
                      {
                        releaseID:
                          release.id,
                      },
                    )
                  }}
                />
              ),
            )}
          </View>
        </View>
      ) : null}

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
  heroMedia: {
    marginHorizontal:
      -spacing.lg,
    marginTop:
      -spacing.md,
    marginBottom:
      spacing.lg,

    /*
     * The reusable media component
     * handles the dark edge vignette
     * and bottom fade.
     */
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },

  identity: {
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.xxxl,
  },

  artistName: {
    color: colors.textPrimary,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    textAlign: 'center',
  },

  bio: {
    maxWidth: 560,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },

  followerCount: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },

  followButton: {
    minWidth: 132,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor:
      colors.primaryOrange,
  },

  followingButton: {
    borderWidth: 1,
    borderColor:
      colors.borderStrong,
    backgroundColor:
      colors.surfaceElevated,
  },

  followButtonText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
  },

  followingButtonText: {
    color: colors.textPrimary,
  },

  followButtonPressed: {
    opacity: 0.65,
  },

  followError: {
    color: colors.error,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },

  section: {
    gap: spacing.md,
    marginBottom: spacing.xxxl,
  },

  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },

  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent:
      'space-between',
  },

  sectionMeta: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },

  trackList: {
    borderTopWidth: 1,
    borderTopColor:
      colors.border,
  },

  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
})
