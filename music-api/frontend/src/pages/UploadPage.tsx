import { useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
// SALEM_AUTO_LYRICS_V1
import { useRef } from 'react'
import { saveTrackLyrics } from '../lib/api'
import { getAudioDurationMS, readLyricsFile } from '../lib/lyricsImport'
import MoodPicker from "../components/music/MoodPicker"


import { useNavigate } from 'react-router-dom'

import { useAuth } from '../context/AuthContext'
import {
  uploadMusic,
  uploadMusicBatch,
  getMoods,
} from '../lib/api'

import type {
  BulkUploadMusicItem,
  BulkUploadMusicStatus,
} from '../types/music'

import type { Mood } from '../types/mood'

const MAX_IMAGE_SIZE = 10 * 1024 * 1024
const MAX_AUDIO_SIZE = 40 * 1024 * 1024
const MAX_BULK_TRACKS = 20

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

const ALLOWED_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
]

type UploadMode =
  | 'single'
  | 'bulk'

type BulkTrack = {
  clientId: string
  audio: File
  songTitle: string
  genre: string
  moodIds: number[]
  status: BulkUploadMusicStatus
  error: string
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function titleFromFilename(filename: string) {
  const withoutExtension =
    filename.replace(/\.[^/.]+$/, '')

  return withoutExtension
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function createClientID() {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}`
}

function UploadPage() {
  const [lyricsFile, setLyricsFile] = useState<File | null>(null)
  const uploadedTrackID = useRef<number | null>(null)
  const navigate = useNavigate()
  const { artist, token } = useAuth()

  const [mode, setMode] =
    useState<UploadMode>('single')

  const [songTitle, setSongTitle] =
    useState('')
  const [genre, setGenre] =
    useState('')

  const [moods, setMoods] =
    useState<Mood[]>([])

  const [selectedMoodIDs, setSelectedMoodIDs] =
    useState<number[]>([])

  const [image, setImage] =
    useState<File | null>(null)
  const [audio, setAudio] =
    useState<File | null>(null)

  const [imagePreview, setImagePreview] =
    useState<string | null>(null)

  const [error, setError] =
    useState('')
  const [isSubmitting, setIsSubmitting] =
    useState(false)

  const [bulkTracks, setBulkTracks] =
    useState<BulkTrack[]>([])

  const [bulkGenre, setBulkGenre] =
    useState('')

  const artistName = artist?.name ?? ''

  useEffect(() => {
    let cancelled = false

    async function loadMoods() {
      try {
        const result = await getMoods()

        if (!cancelled) {
          setMoods(result.moods ?? [])
        }
      } catch {
        if (!cancelled) {
          setMoods([])
        }
      }
    }

    void loadMoods()

    return () => {
      cancelled = true
    }
  }, [])

  const canSubmit = useMemo(() => {
    return Boolean(
      songTitle.trim() &&
        genre.trim() &&
        selectedMoodIDs.length > 0 &&
        image &&
        audio &&
        token &&
        artistName &&
        !isSubmitting,
    )
  }, [
    songTitle,
    genre,
    selectedMoodIDs,
    image,
    audio,
    token,
    artistName,
    isSubmitting,
  ])

  const canSubmitBulk = useMemo(() => {
    if (
      !token ||
      !artistName ||
      !image ||
      bulkTracks.length === 0 ||
      isSubmitting
    ) {
      return false
    }

    return bulkTracks.every(
      (track) =>
        track.songTitle.trim() &&
        track.genre.trim() &&
        track.status !== 'uploading',
    )
  }, [
    token,
    artistName,
    image,
    bulkTracks,
    isSubmitting,
  ])

  const bulkSummary = useMemo(() => {
    return bulkTracks.reduce(
      (summary, track) => {
        summary[track.status] += 1
        return summary
      },
      {
        queued: 0,
        uploading: 0,
        success: 0,
        failed: 0,
      },
    )
  }, [bulkTracks])

  function changeMode(nextMode: UploadMode) {
    if (isSubmitting) {
      return
    }

    setError('')
    setMode(nextMode)
  }

  function handleImageChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    setError('')

    const file = event.target.files?.[0]

    if (!file) {
      setImage(null)

      if (imagePreview) {
        URL.revokeObjectURL(imagePreview)
      }

      setImagePreview(null)
      return
    }

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError(
        'Cover image must be a JPG, PNG or WebP file.',
      )

      event.target.value = ''
      return
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setError(
        'Cover image must be smaller than 10 MB.',
      )

      event.target.value = ''
      return
    }

    if (imagePreview) {
      URL.revokeObjectURL(imagePreview)
    }

    setImage(file)
    setImagePreview(
      URL.createObjectURL(file),
    )
  }

  function handleAudioChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    setError('')

    const file = event.target.files?.[0]

    if (!file) {
      setAudio(null)
      return
    }

    if (!ALLOWED_AUDIO_TYPES.includes(file.type)) {
      setError(
        'Audio must be MP3, WAV, OGG or M4A.',
      )

      event.target.value = ''
      setAudio(null)
      return
    }

    if (file.size > MAX_AUDIO_SIZE) {
      setError(
        'Audio file must be smaller than 40 MB.',
      )

      event.target.value = ''
      setAudio(null)
      return
    }

    setAudio(file)
  }

  function handleBulkAudioChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    setError('')

    const selectedFiles =
      Array.from(event.target.files ?? [])

    event.target.value = ''

    if (selectedFiles.length === 0) {
      return
    }

    const availableSlots =
      MAX_BULK_TRACKS - bulkTracks.length

    if (availableSlots <= 0) {
      setError(
        `A bulk upload can contain up to ${MAX_BULK_TRACKS} tracks.`,
      )
      return
    }

    const files =
      selectedFiles.slice(0, availableSlots)

    const rejected = selectedFiles.filter(
      (file) =>
        !ALLOWED_AUDIO_TYPES.includes(file.type) ||
        file.size > MAX_AUDIO_SIZE,
    )

    const accepted = files.filter(
      (file) =>
        ALLOWED_AUDIO_TYPES.includes(file.type) &&
        file.size <= MAX_AUDIO_SIZE,
    )

    const newTracks: BulkTrack[] =
      accepted.map((file) => ({
        clientId: createClientID(),
        audio: file,
        songTitle: titleFromFilename(
          file.name,
        ),
        genre: bulkGenre.trim(),
        moodIds: [...selectedMoodIDs],
        status: 'queued',
        error: '',
      }))

    setBulkTracks((current) => [
      ...current,
      ...newTracks,
    ])

    if (
      selectedFiles.length > availableSlots
    ) {
      setError(
        `Only ${availableSlots} more track${
          availableSlots === 1 ? '' : 's'
        } could be added. The batch limit is ${MAX_BULK_TRACKS}.`,
      )
      return
    }

    if (rejected.length > 0) {
      setError(
        `${rejected.length} file${
          rejected.length === 1 ? '' : 's'
        } were skipped because the format is unsupported or the file is larger than 40 MB.`,
      )
    }
  }

  function updateBulkTrack(
    clientId: string,
    field: 'songTitle' | 'genre',
    value: string,
  ) {
    setBulkTracks((current) =>
      current.map((track) =>
        track.clientId === clientId
          ? {
              ...track,
              [field]: value,
              status:
                track.status === 'failed'
                  ? 'queued'
                  : track.status,
              error:
                track.status === 'failed'
                  ? ''
                  : track.error,
            }
          : track,
      ),
    )
  }

  function removeBulkTrack(
    clientId: string,
  ) {
    if (isSubmitting) {
      return
    }

    setBulkTracks((current) =>
      current.filter(
        (track) =>
          track.clientId !== clientId,
      ),
    )
  }

  function applyGenreToAll() {
    const value = bulkGenre.trim()

    if (!value) {
      setError(
        'Enter a shared genre before applying it.',
      )
      return
    }

    setError('')

    setBulkTracks((current) =>
      current.map((track) => ({
        ...track,
        genre: value,
        status:
          track.status === 'failed'
            ? 'queued'
            : track.status,
        error:
          track.status === 'failed'
            ? ''
            : track.error,
      })),
    )
  }

  async function uploadWithLyrics(payload: Parameters<typeof uploadMusic>[0], authToken: string) {
    // Validate before uploading media. Retry the same track if lyrics saving fails.
    const lyrics = lyricsFile
      ? await readLyricsFile(lyricsFile, await getAudioDurationMS(payload.audio))
      : null
    if (uploadedTrackID.current === null) {
      const created = await uploadMusic(payload, authToken)
      uploadedTrackID.current = created.id
    }
    if (lyrics) {
      try {
        await saveTrackLyrics(uploadedTrackID.current, lyrics, authToken)
      } catch (err) {
        throw new Error(`Song uploaded (ID ${uploadedTrackID.current}), but lyrics were not saved. Keep this page open and press Publish song again to retry saving lyrics without uploading the song again. ${err instanceof Error ? err.message : ''}`)
      }
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setError('')

    if (!artist || !token) {
      setError(
        'Your login session is missing. Please log in again.',
      )
      return
    }

    if (!songTitle.trim()) {
      setError('Enter the song title.')
      return
    }

    if (!genre.trim()) {
      setError('Enter the song genre.')
      return
    }

    if (selectedMoodIDs.length === 0) {
      setError('Choose at least one mood.')
      return
    }

    if (!image) {
      setError('Choose a cover image.')
      return
    }

    if (!audio) {
      setError('Choose an audio file.')
      return
    }

    setIsSubmitting(true)

    try {
      await uploadWithLyrics(
        {
          artistName: artist.name,
          songTitle: songTitle.trim(),
          genre: genre.trim(),
          moodIds: selectedMoodIDs,
          image,
          audio,
        },
        token,
      )

      navigate('/my-music', {
        replace: true,
        state: {
          message:
            'Your music was uploaded successfully.',
        },
      })
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError(
          'Unable to upload your music. Please try again.',
        )
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  async function uploadBulkTracks(
    tracks: BulkTrack[],
  ) {
    if (!artist || !token) {
      setError(
        'Your login session is missing. Please log in again.',
      )
      return
    }

    if (!image) {
      setError(
        'Choose shared cover artwork for this batch.',
      )
      return
    }

    if (tracks.length === 0) {
      setError(
        'Choose at least one audio file.',
      )
      return
    }

    const invalidTrack =
      tracks.find(
        (track) =>
          !track.songTitle.trim() ||
          !track.genre.trim() ||
          track.moodIds.length === 0,
      )

    if (invalidTrack) {
      setError(
        'Every track must have a title, genre and at least one mood before uploading.',
      )
      return
    }

    setError('')
    setIsSubmitting(true)

    const items: BulkUploadMusicItem[] =
      tracks.map((track) => ({
        clientId: track.clientId,
        payload: {
          artistName: artist.name,
          songTitle:
            track.songTitle.trim(),
          genre: track.genre.trim(),
          moodIds: track.moodIds,
          image,
          audio: track.audio,
        },
      }))

    try {
      await uploadMusicBatch(
        items,
        token,
        {
          concurrency: 3,

          onProgress: (progress) => {
            setBulkTracks((current) =>
              current.map((track) =>
                track.clientId ===
                progress.clientId
                  ? {
                      ...track,
                      status:
                        progress.status,
                      error:
                        progress.error ?? '',
                    }
                  : track,
              ),
            )
          },
        },
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'The bulk upload could not be completed.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleBulkSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    const pendingTracks =
      bulkTracks.filter(
        (track) =>
          track.status !== 'success',
      )

    await uploadBulkTracks(
      pendingTracks,
    )
  }

  async function retryBulkTrack(
    clientId: string,
  ) {
    const track =
      bulkTracks.find(
        (item) =>
          item.clientId === clientId,
      )

    if (!track) {
      return
    }

    await uploadBulkTracks([track])
  }

  return (
    <>
      <header className="page-header">
        <p className="eyebrow">
          ARTIST STUDIO
        </p>

        <h2>Upload music</h2>

        <p>
          Publish one song or prepare a batch
          of tracks for your SalemX artist
          catalog.
        </p>
      </header>

      <div
        className="upload-mode-switch"
        role="group"
        aria-label="Upload mode"
      >
        <button
          type="button"
          className={
            mode === 'single'
              ? 'upload-mode-button active'
              : 'upload-mode-button'
          }
          onClick={() =>
            changeMode('single')
          }
          disabled={isSubmitting}
        >
          Single upload
        </button>

        <button
          type="button"
          className={
            mode === 'bulk'
              ? 'upload-mode-button active'
              : 'upload-mode-button'
          }
          onClick={() =>
            changeMode('bulk')
          }
          disabled={isSubmitting}
        >
          Bulk upload
        </button>
      </div>

      {mode === 'single' ? (
        <section className="upload-layout">
          <form
            className="upload-form"
            onSubmit={handleSubmit}
          >
            <div className="upload-form-section">
              <div className="upload-section-heading">
                <span className="upload-step">
                  1
                </span>

                <div>
                  <h3>
                    Song information
                  </h3>

                  <p>
                    Tell listeners about your
                    track.
                  </p>
                </div>
              </div>

              <div className="upload-fields">
                <label>
                  Artist

                  <input
                    type="text"
                    value={artistName}
                    disabled
                  />

                  <small>
                    Taken from your
                    authenticated artist
                    account.
                  </small>
                </label>

                <label>
                  Song title

                  <input
                    type="text"
                    value={songTitle}
                    onChange={(event) =>
                      setSongTitle(
                        event.target.value,
                      )
                    }
                    placeholder="Enter song title"
                    maxLength={150}
                    disabled={isSubmitting}
                    required
                  />
                </label>

                <label>
                  Genre

                  <input
                    type="text"
                    value={genre}
                    onChange={(event) =>
                      setGenre(
                        event.target.value,
                      )
                    }
                    placeholder="e.g. Afrobeats"
                    maxLength={80}
                    disabled={isSubmitting}
                    required
                  />
                </label>

                <div className="upload-mood-field">
                  <MoodPicker
                    moods={moods}
                    selected={selectedMoodIDs}
                    onChange={setSelectedMoodIDs}
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            </div>

            <div className="upload-form-section">
              <div className="upload-section-heading">
                <span className="upload-step">
                  2
                </span>

                <div>
                  <h3>
                    Cover artwork
                  </h3>

                  <p>
                    Add artwork listeners will
                    see throughout the
                    platform.
                  </p>
                </div>
              </div>

              <label className="file-drop">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={
                    handleImageChange
                  }
                  disabled={isSubmitting}
                />

                {imagePreview ? (
                  <div className="cover-preview">
                    <img
                      src={imagePreview}
                      alt="Selected cover preview"
                    />

                    <div>
                      <strong>
                        {image?.name}
                      </strong>

                      <span>
                        {image
                          ? formatFileSize(
                              image.size,
                            )
                          : ''}
                      </span>

                      <small>
                        Click to choose another
                        image
                      </small>
                    </div>
                  </div>
                ) : (
                  <div className="file-drop-content">
                    <span className="file-icon">
                      +
                    </span>

                    <strong>
                      Choose cover artwork
                    </strong>

                    <span>
                      JPG, PNG or WebP · Max
                      10 MB
                    </span>
                  </div>
                )}
              </label>
            </div>

            <div className="upload-form-section">
              <div className="upload-section-heading">
                <span className="upload-step">
                  3
                </span>

                <div>
                  <h3>Audio file</h3>

                  <p>
                    Select the audio file that
                    listeners will stream.
                  </p>
                </div>
              </div>

              <label className="file-drop audio-drop">
                <input
                  type="file"
                  accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4"
                  onChange={
                    handleAudioChange
                  }
                  disabled={isSubmitting}
                />

                <div className="file-drop-content">
                  <span className="file-icon">
                    ♪
                  </span>

                  {audio ? (
                    <>
                      <strong>
                        {audio.name}
                      </strong>

                      <span>
                        {formatFileSize(
                          audio.size,
                        )}
                      </span>

                      <small>
                        Click to choose another
                        audio file
                      </small>
                    </>
                  ) : (
                    <>
                      <strong>
                        Choose audio file
                      </strong>

                      <span>
                        MP3, WAV, OGG or M4A ·
                        Max 40 MB
                      </span>
                    </>
                  )}
                </div>
              </label>
            </div>

            {error && (
              <div
                className="form-error"
                role="alert"
              >
                {error}
              </div>
            )}

            <div className="upload-form-section">
              <h3>Synchronized lyrics (optional)</h3>
              <p>Upload the JSON made from the LRC for this audio. It will be checked and saved automatically.</p>
              <label>
                Lyrics JSON
                <input type="file" accept=".json,application/json"
                  disabled={isSubmitting}
                  onChange={event => setLyricsFile(event.target.files?.[0] ?? null)} />
              </label>
              {lyricsFile && <p>{lyricsFile.name}</p>}
            </div>

            <div className="upload-submit-row">
              <p>
                Your music will be connected
                to{' '}
                <strong>
                  {artistName}
                </strong>.
              </p>

              <button
                type="submit"
                className="primary-button upload-submit"
                disabled={!canSubmit}
              >
                {isSubmitting
                  ? 'Uploading...'
                  : 'Publish song'}
              </button>
            </div>
          </form>

          <UploadHelp />
        </section>
      ) : (
        <section className="upload-layout">
          <form
            className="upload-form"
            onSubmit={handleBulkSubmit}
          >
            <div className="upload-form-section">
              <div className="upload-section-heading">
                <span className="upload-step">
                  1
                </span>

                <div>
                  <h3>
                    Batch information
                  </h3>

                  <p>
                    Prepare up to{' '}
                    {MAX_BULK_TRACKS} tracks
                    in one upload session.
                  </p>
                </div>
              </div>

              <div className="upload-fields">
                <label>
                  Artist

                  <input
                    type="text"
                    value={artistName}
                    disabled
                  />

                  <small>
                    Every track will belong to
                    your authenticated artist
                    account.
                  </small>
                </label>

                <label>
                  Shared genre

                  <input
                    type="text"
                    value={bulkGenre}
                    onChange={(event) =>
                      setBulkGenre(
                        event.target.value,
                      )
                    }
                    placeholder="e.g. Afrobeats"
                    maxLength={80}
                    disabled={isSubmitting}
                  />
                </label>

                <div className="bulk-apply-field">
                  <span>
                    Apply shared metadata
                  </span>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={
                      applyGenreToAll
                    }
                    disabled={
                      isSubmitting ||
                      bulkTracks.length === 0
                    }
                  >
                    Apply genre to all
                  </button>
                </div>
              </div>
            </div>

            <div className="upload-form-section">
              <div className="upload-section-heading">
                <span className="upload-step">
                  2
                </span>

                <div>
                  <h3>
                    Shared cover artwork
                  </h3>

                  <p>
                    This artwork will be used
                    for every track in this
                    batch.
                  </p>
                </div>
              </div>

              <label className="file-drop">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={
                    handleImageChange
                  }
                  disabled={isSubmitting}
                />

                {imagePreview ? (
                  <div className="cover-preview">
                    <img
                      src={imagePreview}
                      alt="Batch cover preview"
                    />

                    <div>
                      <strong>
                        {image?.name}
                      </strong>

                      <span>
                        {image
                          ? formatFileSize(
                              image.size,
                            )
                          : ''}
                      </span>

                      <small>
                        Shared by all tracks in
                        this batch
                      </small>
                    </div>
                  </div>
                ) : (
                  <div className="file-drop-content">
                    <span className="file-icon">
                      +
                    </span>

                    <strong>
                      Choose shared artwork
                    </strong>

                    <span>
                      JPG, PNG or WebP · Max
                      10 MB
                    </span>
                  </div>
                )}
              </label>
            </div>

            <div className="upload-form-section">
              <div className="upload-section-heading">
                <span className="upload-step">
                  3
                </span>

                <div>
                  <h3>
                    Select tracks
                  </h3>

                  <p>
                    Choose multiple audio files.
                    Titles are suggested from
                    filenames and can be
                    edited.
                  </p>
                </div>
              </div>

              <label className="file-drop audio-drop">
                <input
                  type="file"
                  multiple
                  accept=".mp3,.wav,.ogg,.m4a,audio/mpeg,audio/wav,audio/ogg,audio/mp4"
                  onChange={
                    handleBulkAudioChange
                  }
                  disabled={
                    isSubmitting ||
                    bulkTracks.length >=
                      MAX_BULK_TRACKS
                  }
                />

                <div className="file-drop-content">
                  <span className="file-icon">
                    ♪
                  </span>

                  <strong>
                    Choose multiple audio files
                  </strong>

                  <span>
                    {bulkTracks.length} /{' '}
                    {MAX_BULK_TRACKS} selected
                  </span>

                  <small>
                    MP3, WAV, OGG or M4A · Max
                    40 MB each
                  </small>
                </div>
              </label>
            </div>

            {bulkTracks.length > 0 && (
              <div className="upload-form-section">
                <div className="bulk-list-header">
                  <div>
                    <h3>
                      Track preparation
                    </h3>

                    <p>
                      Review metadata before
                      starting the batch.
                    </p>
                  </div>

                  <strong>
                    {bulkTracks.length}{' '}
                    track
                    {bulkTracks.length === 1
                      ? ''
                      : 's'}
                  </strong>
                </div>

                <div className="bulk-track-list">
                  {bulkTracks.map(
                    (track, index) => (
                      <article
                        className="bulk-track-card"
                        key={track.clientId}
                      >
                        <div className="bulk-track-number">
                          {index + 1}
                        </div>

                        <div className="bulk-track-main">
                          <div className="bulk-track-file">
                            <strong>
                              {
                                track.audio
                                  .name
                              }
                            </strong>

                            <span>
                              {formatFileSize(
                                track.audio
                                  .size,
                              )}
                            </span>
                          </div>

                          <div className="bulk-track-fields">
                            <label>
                              Title

                              <input
                                type="text"
                                value={
                                  track.songTitle
                                }
                                onChange={(
                                  event,
                                ) =>
                                  updateBulkTrack(
                                    track.clientId,
                                    'songTitle',
                                    event
                                      .target
                                      .value,
                                  )
                                }
                                maxLength={
                                  150
                                }
                                disabled={
                                  isSubmitting ||
                                  track.status ===
                                    'success'
                                }
                              />
                            </label>

                            <label>
                              Genre

                              <input
                                type="text"
                                value={
                                  track.genre
                                }
                                onChange={(
                                  event,
                                ) =>
                                  updateBulkTrack(
                                    track.clientId,
                                    'genre',
                                    event
                                      .target
                                      .value,
                                  )
                                }
                                maxLength={
                                  80
                                }
                                disabled={
                                  isSubmitting ||
                                  track.status ===
                                    'success'
                                }
                              />
                            </label>
                          </div>

                          {track.error && (
                            <p className="bulk-track-error">
                              {track.error}
                            </p>
                          )}
                        </div>

                        <div className="bulk-track-actions">
                          <span
                            className={`bulk-status bulk-status-${track.status}`}
                          >
                            {track.status}
                          </span>

                          {track.status ===
                            'failed' && (
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() =>
                                retryBulkTrack(
                                  track.clientId,
                                )
                              }
                              disabled={
                                isSubmitting
                              }
                            >
                              Retry
                            </button>
                          )}

                          {track.status !==
                            'success' && (
                            <button
                              type="button"
                              className="bulk-remove-button"
                              onClick={() =>
                                removeBulkTrack(
                                  track.clientId,
                                )
                              }
                              disabled={
                                isSubmitting
                              }
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </article>
                    ),
                  )}
                </div>
              </div>
            )}

            {error && (
              <div
                className="form-error"
                role="alert"
              >
                {error}
              </div>
            )}

            <div className="upload-submit-row bulk-submit-row">
              <div>
                <p>
                  <strong>
                    {bulkSummary.success}
                  </strong>{' '}
                  completed ·{' '}
                  <strong>
                    {bulkSummary.failed}
                  </strong>{' '}
                  failed ·{' '}
                  <strong>
                    {bulkSummary.queued}
                  </strong>{' '}
                  queued
                </p>

                {bulkSummary.uploading >
                  0 && (
                  <small>
                    {
                      bulkSummary.uploading
                    }{' '}
                    currently uploading
                  </small>
                )}
              </div>

              <button
                type="submit"
                className="primary-button upload-submit"
                disabled={!canSubmitBulk}
              >
                {isSubmitting
                  ? 'Uploading batch...'
                  : bulkSummary.failed > 0
                    ? 'Retry failed tracks'
                    : 'Upload batch'}
              </button>
            </div>
          </form>

          <UploadHelp bulk />
        </section>
      )}
    </>
  )
}

function UploadHelp({
  bulk = false,
}: {
  bulk?: boolean
}) {
  return (
    <aside className="upload-help">
      <p className="eyebrow">
        BEFORE YOU PUBLISH
      </p>

      <h3>
        {bulk
          ? 'Bulk upload checklist'
          : 'Upload checklist'}
      </h3>

      <div className="upload-checklist">
        <div>
          <span>01</span>

          <p>
            Check every title and genre before
            starting the upload.
          </p>
        </div>

        <div>
          <span>02</span>

          <p>
            Use clear square artwork for the
            best presentation.
          </p>
        </div>

        <div>
          <span>03</span>

          <p>
            Upload only music you have the
            right to publish.
          </p>
        </div>

        <div>
          <span>04</span>

          <p>
            Keep this page open until all
            uploads finish. Failed tracks can
            be retried individually.
          </p>
        </div>
      </div>
    </aside>
  )
}

export default UploadPage
