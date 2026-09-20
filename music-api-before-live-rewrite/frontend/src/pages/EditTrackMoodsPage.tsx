import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react'

import {
  Link,
  useNavigate,
  useParams,
} from 'react-router-dom'

import MoodPicker from '../components/music/MoodPicker'

import {
  getMoods,
  getMusic,
  getMyTrackMoods,
  updateMyTrackMoods,
} from '../lib/api'

import {
  useAuth,
} from '../context/AuthContext'

import type {
  Mood,
} from '../types/mood'

import type {
  Music,
} from '../types/music'

function EditTrackMoodsPage() {
  const navigate =
    useNavigate()

  const {
    id,
  } = useParams()

  const {
    token,
    artist,
  } = useAuth()

  const musicID =
    Number(id)

  const [
    track,
    setTrack,
  ] =
    useState<Music | null>(
      null,
    )

  const [
    moods,
    setMoods,
  ] =
    useState<Mood[]>([])

  const [
    selected,
    setSelected,
  ] =
    useState<number[]>([])

  const [
    loading,
    setLoading,
  ] =
    useState(true)

  const [
    saving,
    setSaving,
  ] =
    useState(false)

  const [
    error,
    setError,
  ] =
    useState('')

  const [
    success,
    setSuccess,
  ] =
    useState('')

  const validID =
    Number.isInteger(
      musicID,
    ) &&
    musicID > 0

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (
        !token ||
        !validID
      ) {
        setLoading(false)
        return
      }

      setLoading(true)
      setError('')

      try {
        const [
          allMusic,
          moodList,
          current,
        ] =
          await Promise.all([
            getMusic(),
            getMoods(),
            getMyTrackMoods(
              musicID,
              token,
            ),
          ])

        if (cancelled) {
          return
        }

        const ownedTrack =
          allMusic.find(
            (item) =>
              item.id === musicID &&
              item.artist_id ===
                artist?.id,
          ) ?? null

        setTrack(
          ownedTrack,
        )

        setMoods(
          moodList.moods ?? [],
        )

        setSelected(
          (current.moods ?? [])
            .map(
              (mood) =>
                mood.id,
            ),
        )
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load track moods.',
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
  }, [
    artist?.id,
    musicID,
    token,
    validID,
  ])

  const canSave =
    useMemo(
      () =>
        selected.length >= 1 &&
        selected.length <= 5 &&
        !saving,
      [
        saving,
        selected.length,
      ],
    )

  async function handleSave(
    event:
      FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (
      !token ||
      !validID ||
      !canSave
    ) {
      return
    }

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const result =
        await updateMyTrackMoods(
          musicID,
          selected,
          token,
        )

      setSelected(
        (result.moods ?? [])
          .map(
            (mood) =>
              mood.id,
          ),
      )

      setSuccess(
        'Track moods updated successfully.',
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update track moods.',
      )
    } finally {
      setSaving(false)
    }
  }

  if (!validID) {
    return (
      <section className="content-panel">
        <h2>
          Invalid track
        </h2>

        <Link to="/my-music">
          Back to My Music
        </Link>
      </section>
    )
  }

  return (
    <>
      <header className="page-header mood-editor-header">
        <div>
          <p className="eyebrow">
            TRACK MOODS
          </p>

          <h1>
            Edit moods
          </h1>

          <p>
            Update how listeners
            discover this song.
          </p>
        </div>

        <Link
          to="/my-music"
          className="release-manager-link"
        >
          Back to My Music
        </Link>
      </header>

      {loading ? (
        <section className="content-panel">
          <p>
            Loading track moods...
          </p>
        </section>
      ) : error && !track ? (
        <section className="content-panel">
          <p className="form-error">
            {error}
          </p>
        </section>
      ) : (
        <section className="content-panel mood-editor-panel">
          <div className="mood-editor-track">
            <div className="mood-editor-artwork">
              {track?.image_url ? (
                <img
                  src={track.image_url}
                  alt=""
                />
              ) : (
                <span>
                  ♪
                </span>
              )}
            </div>

            <div>
              <span>
                EDITING
              </span>

              <h2>
                {track?.song_title ??
                  `Track #${musicID}`}
              </h2>

              <p>
                {track?.artist_name ??
                  artist?.name ??
                  'Artist'}
              </p>
            </div>
          </div>

          <form
            className="mood-editor-form"
            onSubmit={handleSave}
          >
            <MoodPicker
              moods={moods}
              selected={selected}
              onChange={setSelected}
              disabled={saving}
              label="Track moods"
            />

            {error && (
              <p className="form-error">
                {error}
              </p>
            )}

            {success && (
              <p className="form-success">
                {success}
              </p>
            )}

            <div className="mood-editor-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={!canSave}
              >
                {saving
                  ? 'Saving...'
                  : 'Save moods'}
              </button>

              <button
                type="button"
                className="secondary-button"
                disabled={saving}
                onClick={() =>
                  navigate(
                    '/my-music',
                  )
                }
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  )
}

export default EditTrackMoodsPage
