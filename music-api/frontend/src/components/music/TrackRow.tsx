import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'

import { Link } from 'react-router-dom'

import { useAuth } from '../../context/AuthContext'
import { useLibrary } from '../../context/LibraryContext'
import { usePlayer } from '../../context/PlayerContext'

import type { Music } from '../../types/music'

import AddToPlaylistButton from './AddToPlaylistButton'

type TrackRowProps = {
  track: Music
  contextTracks?: Music[]
  onRemove?: (track: Music) => Promise<void> | void
  removeLabel?: string
  removeDisabled?: boolean
}

type TrackRowIconProps = {
  name:
    | 'more'
    | 'heart'
    | 'heart-filled'
    | 'queue'
    | 'next'
    | 'remove'
    | 'music'
}

function TrackRowIcon({
  name,
}: TrackRowIconProps) {
  const common = {
    width: 19,
    height: 19,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }

  if (name === 'more') {
    return (
      <svg {...common}>
        <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
        <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
      </svg>
    )
  }

  if (name === 'heart' || name === 'heart-filled') {
    return (
      <svg
        {...common}
        fill={
          name === 'heart-filled'
            ? 'currentColor'
            : 'none'
        }
      >
        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
      </svg>
    )
  }

  if (name === 'queue') {
    return (
      <svg {...common}>
        <path d="M4 6h10M4 12h10M4 18h7" />
        <path d="m16 15 4 3-4 3v-6Z" fill="currentColor" stroke="none" />
      </svg>
    )
  }

  if (name === 'next') {
    return (
      <svg {...common}>
        <path d="M5 6h9M5 12h7M5 18h5" />
        <path d="m15 15 4 3-4 3v-6Z" fill="currentColor" stroke="none" />
      </svg>
    )
  }

  if (name === 'remove') {
    return (
      <svg {...common}>
        <path d="M5 12h14" />
      </svg>
    )
  }

  return (
    <svg {...common}>
      <path d="M9 18V6l9-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="15.5" cy="16" r="2.5" />
    </svg>
  )
}

function TrackRow({
  track,
  contextTracks,
  onRemove,
  removeLabel = 'Remove',
  removeDisabled = false,
}: TrackRowProps) {
  const {
    isAuthenticated,
  } = useAuth()

  const {
    isLiked,
    toggleLike,
  } = useLibrary()

  const {
    currentTrack,
    isPlaying,
    playTrack,
    enqueue,
    enqueueNext,
  } = usePlayer()

  const menuRef =
    useRef<HTMLDivElement | null>(null)

  const [isMenuOpen, setIsMenuOpen] =
    useState(false)

  const [isLikePending, setIsLikePending] =
    useState(false)

  const [statusMessage, setStatusMessage] =
    useState('')

  const liked = isLiked(track.id)

  const isCurrentTrack =
    currentTrack?.id === track.id

  const isThisTrackPlaying =
    isCurrentTrack && isPlaying

  useEffect(() => {
    if (!isMenuOpen) {
      return
    }

    function handlePointerDown(
      event: PointerEvent,
    ) {
      if (
        menuRef.current &&
        !menuRef.current.contains(
          event.target as Node,
        )
      ) {
        setIsMenuOpen(false)
      }
    }

    function handleKeyDown(
      event: globalThis.KeyboardEvent,
    ) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false)
      }
    }

    document.addEventListener(
      'pointerdown',
      handlePointerDown,
    )

    document.addEventListener(
      'keydown',
      handleKeyDown,
    )

    return () => {
      document.removeEventListener(
        'pointerdown',
        handlePointerDown,
      )

      document.removeEventListener(
        'keydown',
        handleKeyDown,
      )
    }
  }, [isMenuOpen])

  function startPlayback() {
    if (!track.audio_url) {
      return
    }

    playTrack(
      track,
      contextTracks ?? [track],
    )
  }

  function handleRowKeyDown(
    event: KeyboardEvent<HTMLElement>,
  ) {
    if (
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault()
      startPlayback()
    }
  }

  function stopRowPlayback(
    event: MouseEvent<HTMLElement>,
  ) {
    event.stopPropagation()
  }

  async function handleLike() {
    if (
      !isAuthenticated ||
      isLikePending
    ) {
      return
    }

    try {
      setIsLikePending(true)
      setStatusMessage('')

      await toggleLike(track)

      setStatusMessage(
        liked
          ? 'Removed from Liked Songs'
          : 'Added to Liked Songs',
      )
    } catch (error) {
      setStatusMessage(
        error instanceof Error
          ? error.message
          : 'Could not update Liked Songs',
      )
    } finally {
      setIsLikePending(false)
    }
  }

  function handlePlayNext() {
    const added = enqueueNext(track)

    setStatusMessage(
      added
        ? 'Playing next'
        : 'This track cannot be queued',
    )
  }

  function handleAddToQueue() {
    const added = enqueue(track)

    setStatusMessage(
      added
        ? 'Added to queue'
        : 'This track cannot be queued',
    )
  }

  async function handleRemove() {
    if (!onRemove || removeDisabled) {
      return
    }

    try {
      setStatusMessage('')
      await onRemove(track)
      setIsMenuOpen(false)
    } catch (error) {
      setStatusMessage(
        error instanceof Error
          ? error.message
          : 'Could not remove track',
      )
    }
  }

  return (
    <article
      className={[
        'library-track',
        'compact-track-row',
        isCurrentTrack
          ? 'is-current-track'
          : '',
      ]
        .filter(Boolean)
        .join(' ')}
      role="button"
      tabIndex={track.audio_url ? 0 : -1}
      aria-label={
        track.audio_url
          ? `${
              isThisTrackPlaying
                ? 'Restart'
                : 'Play'
            } ${track.song_title} by ${track.artist_name}`
          : `${track.song_title} by ${track.artist_name}`
      }
      aria-disabled={!track.audio_url}
      onClick={startPlayback}
      onKeyDown={handleRowKeyDown}
    >
      <div className="library-track-cover compact-track-artwork">
        {track.image_url ? (
          <img
            src={track.image_url}
            alt={`${track.song_title} cover`}
          />
        ) : (
          <TrackRowIcon name="music" />
        )}
      </div>

      <div className="library-track-info compact-track-copy">
        <strong title={track.song_title}>
          {track.song_title}
        </strong>

        {track.artist_id ? (
          <Link
            to={`/artists/${track.artist_id}`}
            className="artist-link"
            onClick={stopRowPlayback}
          >
            {track.artist_name}
          </Link>
        ) : (
          <span>
            {track.artist_name}
          </span>
        )}
      </div>

      <div className="compact-track-tail">
        {track.genre && (
          <span
            className="genre-pill compact-track-genre"
            title={track.genre}
          >
            {track.genre}
          </span>
        )}

        <div
          ref={menuRef}
          className="track-actions"
          onClick={stopRowPlayback}
        >
          <button
            type="button"
            className={[
              'track-actions-trigger',
              isMenuOpen ? 'active' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-label={`More options for ${track.song_title}`}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            onClick={(event) => {
              event.stopPropagation()
              setStatusMessage('')
              setIsMenuOpen(
                (open) => !open,
              )
            }}
          >
            <TrackRowIcon name="more" />
          </button>

          {isMenuOpen && (
            <div
              className="track-actions-menu"
              role="menu"
              aria-label={`Actions for ${track.song_title}`}
            >
              <div className="track-actions-heading">
                <div>
                  <strong>
                    {track.song_title}
                  </strong>

                  <span>
                    {track.artist_name}
                  </span>
                </div>
              </div>

              {isAuthenticated && (
                <button
                  type="button"
                  className={
                    liked
                      ? 'track-menu-action active'
                      : 'track-menu-action'
                  }
                  disabled={isLikePending}
                  onClick={() =>
                    void handleLike()
                  }
                >
                  <TrackRowIcon
                    name={
                      liked
                        ? 'heart-filled'
                        : 'heart'
                    }
                  />

                  <span>
                    {isLikePending
                      ? 'Updating...'
                      : liked
                        ? 'Unlike'
                        : 'Like'}
                  </span>
                </button>
              )}

              <div className="track-menu-playlist">
                <AddToPlaylistButton
                  track={track}
                />
              </div>

              <button
                type="button"
                className="track-menu-action"
                disabled={!track.audio_url}
                onClick={handlePlayNext}
              >
                <TrackRowIcon name="next" />
                <span>Play next</span>
              </button>

              <button
                type="button"
                className="track-menu-action"
                disabled={!track.audio_url}
                onClick={handleAddToQueue}
              >
                <TrackRowIcon name="queue" />
                <span>Add to queue</span>
              </button>

              {onRemove && (
                <>
                  <div className="track-menu-divider" />

                  <button
                    type="button"
                    className="track-menu-action track-menu-remove"
                    disabled={removeDisabled}
                    onClick={() =>
                      void handleRemove()
                    }
                  >
                    <TrackRowIcon name="remove" />

                    <span>
                      {removeDisabled
                        ? 'Removing...'
                        : removeLabel}
                    </span>
                  </button>
                </>
              )}

              {statusMessage && (
                <p className="track-menu-status">
                  {statusMessage}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

export default TrackRow
