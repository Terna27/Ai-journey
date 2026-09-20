import {
  useEffect,
  useState,
} from 'react'

import {
  Link,
  useNavigate,
  useParams,
} from 'react-router-dom'

import {
  useAuth,
} from '../context/AuthContext'

import {
  usePlayer,
} from '../context/PlayerContext'

import {
  getMoodTracks,
} from '../lib/api'

import type {
  MoodTracksResponse,
} from '../types/mood'

import type {
  Music,
} from '../types/music'

function MoodPage() {
  const {
    slug = '',
  } = useParams()

  const navigate =
    useNavigate()

  const {
    isAuthenticated,
  } = useAuth()

  const {
    playTrack,
    currentTrack,
    isPlaying,
  } = usePlayer()

  const [
    result,
    setResult,
  ] =
    useState<MoodTracksResponse | null>(
      null,
    )

  const [
    loading,
    setLoading,
  ] =
    useState(true)

  const [
    error,
    setError,
  ] =
    useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!slug) {
        setLoading(false)
        setError(
          'Mood was not found.',
        )
        return
      }

      setLoading(true)
      setError('')

      try {
        const response =
          await getMoodTracks(
            slug,
          )

        if (!cancelled) {
          setResult(response)
        }
      } catch (err) {
        if (!cancelled) {
          setResult(null)

          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load mood.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [slug])

  function handlePlay(
    track: Music,
  ) {
    if (!isAuthenticated) {
      navigate(
        '/login',
        {
          state: {
            from:
              `/moods/${slug}`,
            message:
              'Please log in to play music.',
          },
        },
      )

      return
    }

    playTrack(
      track,
      result?.tracks ?? [
        track,
      ],
    )
  }

  return (
    <>
      <header className="page-header mood-detail-header">
        <div>
          <Link
            to="/moods"
            className="mood-back-link"
          >
            ← All moods
          </Link>

          <p className="eyebrow">
            MOOD
          </p>

          <h1>
            {result?.mood.name ??
              'Mood'}
          </h1>

          <p>
            {result?.mood.description ??
              'Music selected for this mood.'}
          </p>
        </div>
      </header>

      {loading && (
        <section className="content-panel">
          <p>
            Loading music...
          </p>
        </section>
      )}

      {!loading && error && (
        <section className="content-panel">
          <p className="form-error">
            {error}
          </p>
        </section>
      )}

      {!loading &&
        !error &&
        result &&
        result.tracks.length ===
          0 && (
          <section className="content-panel">
            <h3>
              No songs here yet
            </h3>

            <p>
              Songs assigned to{' '}
              {result.mood.name} will
              appear here.
            </p>
          </section>
        )}

      {!loading &&
        !error &&
        result &&
        result.tracks.length > 0 && (
          <section>
            <div className="section-heading">
              <div>
                <p className="eyebrow">
                  {
                    result.mood
                      .name
                  }
                </p>

                <h3>
                  Songs for this mood
                </h3>
              </div>

              <span className="text-button">
                {
                  result.tracks
                    .length
                }{' '}
                tracks
              </span>
            </div>

            <div className="music-grid">
              {result.tracks.map(
                (
                  track,
                  index,
                ) => {
                  const current =
                    currentTrack?.id ===
                    track.id

                  const playing =
                    current &&
                    isPlaying

                  return (
                    <article
                      key={
                        track.id
                      }
                      className="music-card"
                    >
                      <button
                        type="button"
                        className={`music-cover mood-track-cover cover-${(
                          index %
                          4
                        ) + 1}`}
                        onClick={() =>
                          handlePlay(
                            track,
                          )
                        }
                        aria-label={`${
                          playing
                            ? 'Pause'
                            : 'Play'
                        } ${
                          track.song_title
                        }`}
                      >
                        {track.image_url && (
                          <img
                            src={
                              track.image_url
                            }
                            alt={`${track.song_title} cover`}
                          />
                        )}

                        <span className="mood-track-play">
                          {playing
                            ? '❚❚'
                            : '▶'}
                        </span>
                      </button>

                      <div className="music-card-content">
                        <div className="music-card-info">
                          <h4 className="music-card-title">
                            {
                              track.song_title
                            }
                          </h4>

                          <p className="music-card-artist">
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
                              track.artist_name
                            )}
                          </p>
                        </div>

                        <div className="music-card-actions">
                          <span className="genre-pill">
                            {
                              track.genre
                            }
                          </span>
                        </div>
                      </div>
                    </article>
                  )
                },
              )}
            </div>
          </section>
        )}
    </>
  )
}

export default MoodPage
