import {
  useEffect,
  useRef,
  useState,
} from 'react'

import { useNavigate } from 'react-router-dom'

import { useAuth } from '../../context/AuthContext'
import { useLibrary } from '../../context/LibraryContext'
import { usePlaylists } from '../../context/PlaylistContext'

import { APIError } from '../../lib/api'

import type { Music } from '../../types/music'

type SaveTrackButtonProps = {
  track: Music
  className?: string
  compact?: boolean
}

function PlusIcon({
  saved,
}: {
  saved: boolean
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      {saved ? (
        <path d="m5 12 4 4L19 6" />
      ) : (
        <path d="M12 5v14M5 12h14" />
      )}
    </svg>
  )
}

function HeartIcon({
  filled,
}: {
  filled: boolean
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        d="M12 21s-7.2-4.35-9.5-8.5C.85 9.5 2.15 5.5 5.75 4.5c2.15-.6 4.15.25 5.25 1.85C12.1 4.75 14.1 3.9 16.25 4.5c3.6 1 4.9 5 3.25 8C17.2 16.65 12 21 12 21Z"
        fill={filled ? 'currentColor' : 'none'}
      />
    </svg>
  )
}

function PlaylistIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M4 6h10M4 11h10M4 16h7" />
      <path d="M18 10v8M14 14h8" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  )
}

function SaveTrackButton({
  track,
  className = '',
  compact = false,
}: SaveTrackButtonProps) {
  const navigate = useNavigate()

  const {
    user,
    isAuthenticated,
  } = useAuth()

  const {
    isLiked,
    toggleLike,
  } = useLibrary()

  const {
    playlists,
    isLoadingPlaylists,
    playlistsError,
    refreshPlaylists,
    createPlaylist,
    addTrack,
  } = usePlaylists()

  const [isOpen, setIsOpen] =
    useState(false)

  const [
    isUpdatingLike,
    setIsUpdatingLike,
  ] = useState(false)

  const [
    pendingPlaylistID,
    setPendingPlaylistID,
  ] = useState<number | null>(null)

  const [
    newPlaylistName,
    setNewPlaylistName,
  ] = useState('')

  const [
    isCreating,
    setIsCreating,
  ] = useState(false)

  const [status, setStatus] =
    useState('')

  const [
    isErrorStatus,
    setIsErrorStatus,
  ] = useState(false)

  const rootRef =
    useRef<HTMLDivElement | null>(null)

  const liked = isLiked(track.id)

  const isVerified =
    Boolean(user?.email_verified)

  useEffect(() => {
    if (!isOpen) {
      return
    }

    function handleKeyDown(
      event: KeyboardEvent,
    ) {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener(
      'keydown',
      handleKeyDown,
    )

    return () => {
      document.removeEventListener(
        'keydown',
        handleKeyDown,
      )
    }
  }, [isOpen])

  async function openSaveSheet() {
    if (!isAuthenticated) {
      navigate('/login', {
        state: {
          message:
            'Please log in to save music.',
        },
      })
      return
    }

    setStatus('')
    setIsErrorStatus(false)
    setNewPlaylistName('')
    setIsOpen(true)

    /*
     * Refresh when opening so the sheet always sees playlists
     * created elsewhere in the application.
     */
    try {
      await refreshPlaylists()
    } catch {
      // PlaylistContext exposes its own error state.
    }
  }

  async function handleLikedSongs() {
    if (isUpdatingLike) {
      return
    }

    try {
      setIsUpdatingLike(true)
      setStatus('')
      setIsErrorStatus(false)

      const wasLiked = liked

      await toggleLike(track)

      setStatus(
        wasLiked
          ? 'Removed from Liked Songs.'
          : 'Added to Liked Songs.',
      )
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not update Liked Songs.',
      )
      setIsErrorStatus(true)
    } finally {
      setIsUpdatingLike(false)
    }
  }

  async function handleAddToPlaylist(
    playlistID: number,
    playlistName: string,
  ) {
    if (pendingPlaylistID !== null) {
      return
    }

    try {
      setPendingPlaylistID(
        playlistID,
      )
      setStatus('')
      setIsErrorStatus(false)

      await addTrack(
        playlistID,
        track.id,
      )

      setStatus(
        `Added to ${playlistName}.`,
      )
    } catch (error) {
      if (
        error instanceof APIError &&
        error.code ===
          'TRACK_ALREADY_IN_PLAYLIST'
      ) {
        setStatus(
          `Already in ${playlistName}.`,
        )
        setIsErrorStatus(false)
        return
      }

      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not add song to playlist.',
      )
      setIsErrorStatus(true)
    } finally {
      setPendingPlaylistID(null)
    }
  }

  async function handleCreateAndAdd() {
    const name =
      newPlaylistName.trim()

    if (
      name === '' ||
      isCreating
    ) {
      return
    }

    try {
      setIsCreating(true)
      setStatus('')
      setIsErrorStatus(false)

      const created =
        await createPlaylist({
          name,
          description: '',
          is_public: false,
        })

      await addTrack(
        created.id,
        track.id,
      )

      setNewPlaylistName('')

      setStatus(
        `Created ${created.name} and added the song.`,
      )
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not create playlist.',
      )
      setIsErrorStatus(true)
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <div
      ref={rootRef}
      className={[
        'save-track',
        compact ? 'is-compact' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <button
        type="button"
        className={[
          'save-track-trigger',
          liked ? 'is-saved' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-label={`Save ${track.song_title}`}
        aria-expanded={isOpen}
        onClick={(event) => {
          event.stopPropagation()
          void openSaveSheet()
        }}
      >
        <PlusIcon saved={liked} />
      </button>

      {isOpen && (
        <div
          className="save-track-backdrop"
          role="presentation"
          onClick={() =>
            setIsOpen(false)
          }
        >
          <section
            className="save-track-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`Save ${track.song_title}`}
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <header className="save-track-header">
              <div className="save-track-heading">
                <span className="save-track-sheet-artwork">
                  {track.image_url ? (
                    <img
                      src={track.image_url}
                      alt=""
                    />
                  ) : (
                    <PlaylistIcon />
                  )}
                </span>

                <span className="save-track-copy">
                  <small>SAVE TO</small>

                  <strong>
                    {track.song_title}
                  </strong>

                  <span>
                    {track.artist_name}
                  </span>
                </span>
              </div>

              <button
                type="button"
                className="save-track-close"
                aria-label="Close save menu"
                onClick={() =>
                  setIsOpen(false)
                }
              >
                <CloseIcon />
              </button>
            </header>

            <div className="save-track-sheet-scroll">
              <div className="save-track-destinations">
                <button
                  type="button"
                  className={[
                    'save-track-destination',
                    liked
                      ? 'is-selected'
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  disabled={isUpdatingLike}
                  onClick={() =>
                    void handleLikedSongs()
                  }
                >
                  <span className="save-track-destination-icon">
                    <HeartIcon
                      filled={liked}
                    />
                  </span>

                  <span className="save-track-destination-copy">
                    <strong>
                      Liked Songs
                    </strong>

                    <small>
                      {liked
                        ? 'Saved to your library'
                        : 'Add to your library'}
                    </small>
                  </span>

                  <span className="save-track-destination-state">
                    {isUpdatingLike
                      ? '…'
                      : liked
                        ? '✓'
                        : '+'}
                  </span>
                </button>
              </div>

              <div className="save-track-playlists">
                <div className="save-track-section-heading">
                  <span>
                    YOUR PLAYLISTS
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      void refreshPlaylists()
                    }
                  >
                    Refresh
                  </button>
                </div>

                {!isVerified && (
                  <p className="save-track-notice">
                    Verify your email address
                    before adding songs to
                    playlists.
                  </p>
                )}

                {isVerified &&
                  isLoadingPlaylists && (
                    <p className="save-track-notice">
                      Loading your playlists...
                    </p>
                  )}

                {isVerified &&
                  !isLoadingPlaylists &&
                  playlistsError && (
                    <div className="save-track-notice is-error">
                      <span>
                        {playlistsError}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          void refreshPlaylists()
                        }
                      >
                        Try again
                      </button>
                    </div>
                  )}

                {isVerified &&
                  !isLoadingPlaylists &&
                  !playlistsError &&
                  playlists.length === 0 && (
                    <p className="save-track-notice">
                      You have no playlists yet.
                      Create one below.
                    </p>
                  )}

                {isVerified &&
                  playlists.length > 0 && (
                    <div className="save-track-playlist-list">
                      {playlists.map(
                        (playlist) => {
                          const isPending =
                            pendingPlaylistID ===
                            playlist.id

                          return (
                            <button
                              key={playlist.id}
                              type="button"
                              className="save-track-playlist-item"
                              disabled={
                                pendingPlaylistID !==
                                null
                              }
                              onClick={() =>
                                void handleAddToPlaylist(
                                  playlist.id,
                                  playlist.name,
                                )
                              }
                            >
                              <span className="save-track-destination-icon">
                                <PlaylistIcon />
                              </span>

                              <span className="save-track-destination-copy">
                                <strong>
                                  {
                                    playlist.name
                                  }
                                </strong>

                                <small>
                                  {playlist.is_public
                                    ? 'Public playlist'
                                    : 'Private playlist'}
                                </small>
                              </span>

                              <span className="save-track-destination-state">
                                {isPending
                                  ? '…'
                                  : '+'}
                              </span>
                            </button>
                          )
                        },
                      )}
                    </div>
                  )}

                {isVerified && (
                  <div className="save-track-create">
                    <label
                      htmlFor={`save-playlist-${track.id}`}
                    >
                      CREATE NEW PLAYLIST
                    </label>

                    <div className="save-track-create-controls">
                      <input
                        id={`save-playlist-${track.id}`}
                        type="text"
                        value={
                          newPlaylistName
                        }
                        maxLength={120}
                        placeholder="Playlist name"
                        disabled={isCreating}
                        onChange={(event) =>
                          setNewPlaylistName(
                            event.target.value,
                          )
                        }
                        onKeyDown={(event) => {
                          if (
                            event.key ===
                            'Enter'
                          ) {
                            event.preventDefault()
                            void handleCreateAndAdd()
                          }
                        }}
                      />

                      <button
                        type="button"
                        disabled={
                          isCreating ||
                          newPlaylistName
                            .trim() === ''
                        }
                        onClick={() =>
                          void handleCreateAndAdd()
                        }
                      >
                        {isCreating
                          ? 'Creating...'
                          : 'Create & add'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {status && (
              <p
                className={[
                  'save-track-status',
                  isErrorStatus
                    ? 'is-error'
                    : 'is-success',
                ].join(' ')}
                role="status"
              >
                {status}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default SaveTrackButton
