import {
  useEffect,
  useMemo,
  useState,
} from 'react'

import {
  Link,
  useLocation,
} from 'react-router-dom'

import LyricsEditor from '../components/music/LyricsEditor'
import { useAuth } from '../context/AuthContext'
import { usePlayer } from '../context/PlayerContext'
import { deleteMusic, getMyMusic } from '../lib/api'
import type { Music } from '../types/music'

type LocationState = {
  message?: string
}

function formatDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return new Intl.DateTimeFormat(
    'en',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    },
  ).format(date)
}

function MyMusicPage() {
  const {
    artist,
    token,
  } = useAuth()

  const {
    currentTrack,
    isPlaying,
    playTrack,
    stopPlayback,
    queue,
    removeFromQueue,
  } = usePlayer()

  const location = useLocation()

  const [music, setMusic] =
    useState<Music[]>([])

  const [search, setSearch] = useState('')

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')
  const [deleteError, setDeleteError] = useState('')
  const [pendingDeleteID, setPendingDeleteID] = useState<number | null>(null)

  const [
    lyricsTrack,
    setLyricsTrack,
  ] = useState<Music | null>(null)

  const locationState =
    location.state as LocationState | null

  useEffect(() => {
    let cancelled = false

    async function loadMusic() {
      try {
        setLoading(true)
        setError('')

        const result =
          await getMyMusic(token!)

        if (!cancelled) {
          setMusic(result)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load your music',
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    if (token) { void loadMusic() } else { setLoading(false); setMusic([]) }

    return () => {
      cancelled = true
    }
  }, [token])

  const myMusic = useMemo(() => {
    if (!artist) {
      return []
    }

    return music.filter(
      (track) =>
        track.artist_id ===
        artist.id,
    )
  }, [artist, music])

  const filteredMusic = useMemo(() => {
    const query = search.trim().toLowerCase()

    if (!query) {
      return myMusic
    }

    return myMusic.filter((track) =>
      track.song_title.toLowerCase().includes(query) ||
      track.genre.toLowerCase().includes(query),
    )
  }, [myMusic, search])

  async function handleDelete(track: Music) {
    if (!token || !artist || track.artist_id !== artist.id || pendingDeleteID !== null) return
    if (!window.confirm(`Permanently delete "${track.song_title}"? This cannot be undone.`)) return
    try {
      setPendingDeleteID(track.id)
      setDeleteError('')
      await deleteMusic(token, track.id)
      if (currentTrack?.id === track.id) stopPlayback()
      for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i].key === `music:${track.id}`) removeFromQueue(i)
      }
      setMusic((items) => items.filter((item) => item.id !== track.id))
      if (lyricsTrack?.id === track.id) setLyricsTrack(null)
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete song')
    } finally {
      setPendingDeleteID(null)
    }
  }

  return (
    <>
      <header className="page-header my-music-page-header">
        <div>
          <p className="eyebrow">
            YOUR LIBRARY
          </p>

          <h2>My Music</h2>

          <p>
            Manage and listen to the
            songs you have uploaded.
          </p>
        </div>

        <div className="my-music-header-actions">
          <Link
            to="/my-releases"
            className="release-manager-link"
          >
            Manage Releases
          </Link>

          <Link
            to="/upload"
            className="release-primary-button"
          >
            Upload Music
          </Link>
        </div>
      </header>

      {locationState?.message && (
        <div
          className="status-message success-message"
          role="status"
        >
          {locationState.message}
        </div>
      )}

      {!loading && !error && myMusic.length > 0 && (
        <section className="content-panel">
          <label htmlFor="my-music-search">
            Search your songs
          </label>

          <input
            id="my-music-search"
            type="search"
            className="admin-search"
            placeholder="Search by song title or genre..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            style={{
              display: 'block',
              width: '100%',
              boxSizing: 'border-box',
              marginTop: '0.5rem',
            }}
          />

          <p role="status">
            {filteredMusic.length} of {myMusic.length} songs
          </p>

          {search && (
            <button
              type="button"
              className="release-secondary-button"
              onClick={() => setSearch('')}
            >
              Clear search
            </button>
          )}
        </section>
      )}

      {!loading && !error &&
        myMusic.length > 0 && filteredMusic.length === 0 && (
          <section className="content-panel">
            <p>No songs match your search.</p>
          </section>
        )}

      {deleteError && <p className="status-message" role="alert">{deleteError}</p>}

      {loading && (
        <section className="content-panel">
          <p>
            Loading your music...
          </p>
        </section>
      )}

      {!loading && error && (
        <section className="content-panel">
          <p>{error}</p>
        </section>
      )}

      {!loading &&
        !error &&
        myMusic.length === 0 && (
          <section className="content-panel">
            <p>
              You have not uploaded any
              music yet.
            </p>
          </section>
        )}

      {!loading &&
        !error &&
        filteredMusic.length > 0 && (
          <section className="my-music-grid">
            {filteredMusic.map(
              (track) => {
                const isCurrentTrack =
                  currentTrack?.id ===
                  track.id

                const isThisTrackPlaying =
                  isCurrentTrack &&
                  isPlaying

                return (
                  <article
                    className={
                      isCurrentTrack
                        ? 'my-music-card playing'
                        : 'my-music-card'
                    }
                    key={track.id}
                  >
                    <div className="my-music-cover">
                      {track.image_url ? (
                        <img
                          src={
                            track.image_url
                          }
                          alt={`${track.song_title} cover`}
                        />
                      ) : (
                        <div className="my-music-cover-fallback">
                          No cover
                        </div>
                      )}

                      {track.audio_url && (
                        <button
                          type="button"
                          className="my-music-play-button"
                          aria-label={
                            isThisTrackPlaying
                              ? `Pause ${track.song_title}`
                              : `Play ${track.song_title}`
                          }
                          onClick={() =>
                            playTrack(
                              track,
                              filteredMusic,
                            )
                          }
                        >
                          {isThisTrackPlaying
                            ? '❚❚'
                            : '▶'}
                        </button>
                      )}
                    </div>

                    <div className="my-music-card-body">
                      <div className="my-music-card-heading">
                        <div>
                          <h3>
                            {
                              track.song_title
                            }
                          </h3>

                          {track.artist_id ? (
                            <Link
                              to={`/artists/${track.artist_id}`}
                              className="artist-link"
                            >
                              {
                                track.artist_name
                              }
                            </Link>
                          ) : (
                            <span>
                              {
                                track.artist_name
                              }
                            </span>
                          )}
                        </div>

                        <span className="music-genre">
                          {track.genre}
                        </span>
                      </div>

                      {track.release_id && (
                        <Link
                          to={`/my-releases/${track.release_id}`}
                          className="music-release-badge"
                        >
                          Release #
                          {track.release_id}
                          {' • '}
                          Track{' '}
                          {track.track_number ??
                            '—'}
                        </Link>
                      )}

                      <p className="music-upload-date">
                        Uploaded{' '}
                        {formatDate(
                          track.date_posted,
                        )}
                      </p>

                      {isThisTrackPlaying && (
                        <p className="music-now-playing">
                          Now playing
                        </p>
                      )}

                      {!track.audio_url && (
                        <p className="music-unavailable">
                          Audio unavailable
                        </p>
                      )}

                      <div className="my-music-management-actions">
                        <button type="button" className="release-delete-button"
                          disabled={!token || pendingDeleteID !== null}
                          onClick={() => void handleDelete(track)}>
                          {pendingDeleteID === track.id ? 'Deleting…' : 'Delete song'}
                        </button>

                        <Link
                          to={`/my-music/${track.id}/moods`}
                          className="release-manager-link"
                        >
                          Edit moods
                        </Link>

                        <button
                          type="button"
                          className="manage-lyrics-button"
                          disabled={!token}
                          onClick={() =>
                            setLyricsTrack(
                              track,
                            )
                          }
                        >
                          Manage Lyrics
                        </button>
                      </div>
                    </div>
                  </article>
                )
              },
            )}
          </section>
        )}

      {lyricsTrack &&
        token && (
          <LyricsEditor
            track={lyricsTrack}
            token={token}
            onClose={() =>
              setLyricsTrack(null)
            }
          />
        )}
    </>
  )
}

export default MyMusicPage
