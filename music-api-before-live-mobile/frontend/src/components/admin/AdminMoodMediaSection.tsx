import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'

import {
  useAuth,
} from '../../context/AuthContext'

import {
  getPlatformMoodMedia,
  updateAdminMoodVideo,
  type PlatformMoodMedia,
} from '../../lib/api'

function AdminMoodMediaSection() {
  const {
    token,
    isSuperAdmin,
  } = useAuth()

  const [
    media,
    setMedia,
  ] =
    useState<PlatformMoodMedia | null>(
      null,
    )

  const [
    video,
    setVideo,
  ] =
    useState<File | null>(
      null,
    )

  const [
    submitting,
    setSubmitting,
  ] = useState(false)

  const [
    error,
    setError,
  ] = useState('')

  const [
    success,
    setSuccess,
  ] = useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const result =
          await getPlatformMoodMedia()

        if (!cancelled) {
          setMedia(result)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load mood media.',
          )
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [])

  if (!isSuperAdmin) {
    return null
  }

  function handleFile(
    event:
      ChangeEvent<HTMLInputElement>,
  ) {
    setVideo(
      event.target.files?.[0] ??
        null,
    )

    setError('')
    setSuccess('')
  }

  async function handleSubmit(
    event:
      FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (!token) {
      setError(
        'Your session is missing. Please log in again.',
      )
      return
    }

    if (!video) {
      setError(
        'Choose a mood background video.',
      )
      return
    }

    setSubmitting(true)
    setError('')
    setSuccess('')

    try {
      const updated =
        await updateAdminMoodVideo(
          video,
          token,
        )

      setMedia(updated)
      setVideo(null)

      setSuccess(
        'Mood background video updated successfully.',
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to update mood video.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="content-panel admin-mood-media-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">
            MOOD DISCOVERY
          </p>

          <h3>
            Mood background video
          </h3>

          <p className="admin-mood-media-help">
            This video appears behind
            the Mood section on the
            public Home page. Only
            Super Admin can replace it.
          </p>
        </div>
      </div>

      {media?.video_url ? (
        <div className="admin-mood-video-preview">
          <video
            src={media.video_url}
            muted
            loop
            autoPlay
            playsInline
          />
        </div>
      ) : (
        <div className="admin-mood-media-empty">
          No Mood background video
          has been uploaded yet.
        </div>
      )}

      <form
        className="admin-mood-media-form"
        onSubmit={handleSubmit}
      >
        <label>
          <span>
            Background video
          </span>

          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            onChange={handleFile}
            disabled={submitting}
          />
        </label>

        <small>
          MP4, WebM or MOV. Maximum
          file size: 50 MB.
        </small>

        {video && (
          <p>
            Selected: {video.name}
          </p>
        )}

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

        <button
          type="submit"
          className="primary-button"
          disabled={
            submitting ||
            !video
          }
        >
          {submitting
            ? 'Uploading...'
            : media?.video_url
              ? 'Replace mood video'
              : 'Upload mood video'}
        </button>
      </form>
    </section>
  )
}

export default AdminMoodMediaSection
