import { useEffect, useMemo, useRef, useState } from 'react'
import {
  analyzeLyricsImport,
  autoResolveCueTimings,
  formatLyricsTimestampMS,
  getAudioDurationMS,
  parseLyricsTimestampInput,
  removeImportedCue,
  SUPPORTED_LYRICS_ACCEPT,
  SUPPORTED_LYRICS_EXTENSIONS,
  updateImportedCue,
  type ImportedCue,
  type ImportTimingIssue,
  type LyricsImportAnalysis,
} from '../../lib/lyricsImport'
import type { SaveTrackLyricsInput } from '../../lib/api'
import '../player/LyricsWordHighlight.css'
import './LyricsImporterPanel.css'

export type UploadImportState = {
  payload: SaveTrackLyricsInput | null
  hasPendingImport: boolean
  errorMessage: string
}

type Props = {
  mode: 'manage' | 'upload'
  audioSource: File | string | null
  defaultLanguageCode?: string
  hasExistingLyrics?: boolean
  disabled?: boolean
  onConfirmSave?: (payload: SaveTrackLyricsInput) => Promise<void>
  onUploadStateChange?: (state: UploadImportState) => void
}

type CueDraft = {
  startText: string
  endText: string
  text: string
  parseError: string
}

function CueCorrectionRow({
  cue,
  index,
  issues,
  disabled,
  onUpdate,
  onRemove,
}: {
  cue: ImportedCue
  index: number
  issues: ImportTimingIssue[]
  disabled?: boolean
  onUpdate: (
    index: number,
    patch: { startMS?: number | null; endMS?: number | null; text?: string; hasExplicitEnd?: boolean },
  ) => void
  onRemove: (index: number) => void
}) {
  const [draft, setDraft] = useState<CueDraft>(() => ({
    startText: cue.startMS !== null ? formatLyricsTimestampMS(cue.startMS) : cue.rawStart ?? '',
    endText: cue.endMS !== null ? formatLyricsTimestampMS(cue.endMS) : cue.rawEnd ?? '',
    text: cue.text,
    parseError: '',
  }))

  function handleApply() {
    const parsedStart = parseLyricsTimestampInput(draft.startText)
    if (parsedStart === null) {
      setDraft((cur) => ({
        ...cur,
        parseError: 'Enter start time as mm:ss.mmm (e.g. 00:15.250) or ms.',
      }))
      return
    }
    const trimmedEnd = draft.endText.trim()
    let parsedEnd: number | null = null
    if (trimmedEnd) {
      parsedEnd = parseLyricsTimestampInput(trimmedEnd)
      if (parsedEnd === null) {
        setDraft((cur) => ({
          ...cur,
          parseError: 'Enter end time as mm:ss.mmm (or leave blank to infer).',
        }))
        return
      }
    }
    setDraft((cur) => ({ ...cur, parseError: '' }))
    onUpdate(index, {
      startMS: parsedStart,
      endMS: parsedEnd,
      hasExplicitEnd: parsedEnd !== null,
      text: draft.text,
    })
  }

  return (
    <div className="lyrics-importer-cue-row" data-has-issues={issues.length > 0 ? 'true' : 'false'}>
      <div className="lyrics-importer-cue-header">
        <strong>Cue {index + 1}</strong>
        {cue.sourceLine !== undefined && <span>Source line {cue.sourceLine}</span>}
        {cue.words && cue.words.length > 0 && <span>{cue.words.length} timed words</span>}
        <button
          type="button"
          className="lyrics-importer-link-btn is-danger"
          disabled={disabled}
          onClick={() => onRemove(index)}
        >
          Remove cue
        </button>
      </div>

      <div className="lyrics-importer-cue-fields">
        <label>
          <span>Start</span>
          <input
            type="text"
            value={draft.startText}
            disabled={disabled}
            placeholder="00:15.000"
            onChange={(e) => setDraft((cur) => ({ ...cur, startText: e.target.value, parseError: '' }))}
          />
        </label>

        <label>
          <span>End (optional)</span>
          <input
            type="text"
            value={draft.endText}
            disabled={disabled}
            placeholder="Inferred"
            onChange={(e) => setDraft((cur) => ({ ...cur, endText: e.target.value, parseError: '' }))}
          />
        </label>

        <label className="lyrics-importer-cue-text-field">
          <span>Lyric line</span>
          <input
            type="text"
            value={draft.text}
            disabled={disabled}
            onChange={(e) => setDraft((cur) => ({ ...cur, text: e.target.value, parseError: '' }))}
          />
        </label>

        <button
          type="button"
          className="lyrics-importer-secondary-btn"
          disabled={disabled}
          onClick={handleApply}
        >
          Apply
        </button>
      </div>

      {draft.parseError && (
        <p className="lyrics-importer-cue-error" role="alert">
          {draft.parseError}
        </p>
      )}
      {issues.map((issue, iIdx) => (
        <p key={`${issue.code}-${iIdx}`} className="lyrics-importer-cue-error" role="alert">
          {issue.message}
        </p>
      ))}
    </div>
  )
}

export default function LyricsImporterPanel({
  mode,
  audioSource,
  defaultLanguageCode = 'und',
  hasExistingLyrics = false,
  disabled = false,
  onConfirmSave,
  onUploadStateChange,
}: Props) {
  const [sourceText, setSourceText] = useState('')
  const [sourceFilename, setSourceFilename] = useState<string | undefined>(undefined)
  const [pasteText, setPasteText] = useState('')
  const [showPasteBox, setShowPasteBox] = useState(false)
  const [showAllCues, setShowAllCues] = useState(false)
  const [languageInput, setLanguageInput] = useState(defaultLanguageCode || 'und')
  const [analysis, setAnalysis] = useState<LyricsImportAnalysis | null>(null)
  const [detectedDurationMS, setDetectedDurationMS] = useState<number | undefined>(undefined)
  const [durationError, setDurationError] = useState('')
  const [readingFile, setReadingFile] = useState(false)
  const [saving, setSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const [previewTimeMS, setPreviewTimeMS] = useState(0)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([])

  const objectPreviewURL = useMemo(() => {
    if (audioSource instanceof File) {
      return URL.createObjectURL(audioSource)
    }
    return null
  }, [audioSource])

  useEffect(() => {
    return () => {
      if (objectPreviewURL) {
        URL.revokeObjectURL(objectPreviewURL)
      }
    }
  }, [objectPreviewURL])

  const previewAudioURL = typeof audioSource === 'string' ? audioSource : objectPreviewURL

  // Keep track duration synchronized with audioSource and re-validate pending import when audio changes.
  useEffect(() => {
    let cancelled = false
    if (!audioSource) {
      Promise.resolve().then(() => {
        if (cancelled) return
        setDetectedDurationMS(undefined)
        setDurationError('')
      })
      return () => {
        cancelled = true
      }
    }

    getAudioDurationMS(audioSource)
      .then((ms) => {
        if (cancelled) return
        setDetectedDurationMS(ms)
        setDurationError('')
        setAnalysis((prev) => {
          if (!prev) return prev
          if (prev.lyricsType === 'PLAIN') return { ...prev, trackDurationMS: ms }
          return analyzeLyricsImport({
            source: sourceText,
            filename: sourceFilename,
            durationMS: ms,
            languageOverride: prev.languageCode,
          })
        })
      })
      .catch((err) => {
        if (cancelled) return
        setDetectedDurationMS(undefined)
        setDurationError(err instanceof Error ? err.message : 'Unable to determine track duration.')
      })

    return () => {
      cancelled = true
    }
  }, [audioSource, sourceFilename, sourceText])

  // Notify UploadPage whenever analyzed payload or validation issues change.
  useEffect(() => {
    if (!onUploadStateChange) return
    if (!analysis) {
      onUploadStateChange({ payload: null, hasPendingImport: false, errorMessage: '' })
      return
    }
    onUploadStateChange({
      payload: analysis.issues.length === 0 ? analysis.payload : null,
      hasPendingImport: true,
      errorMessage:
        analysis.issues.length > 0
          ? analysis.summaryError || 'Resolve the highlighted lyrics timing issues before publishing.'
          : '',
    })
  }, [analysis, onUploadStateChange])

  async function resolveTrackDurationIfNeeded(): Promise<number | undefined> {
    if (detectedDurationMS !== undefined && detectedDurationMS > 0) return detectedDurationMS
    if (!audioSource) return undefined
    try {
      const ms = await getAudioDurationMS(audioSource)
      setDetectedDurationMS(ms)
      setDurationError('')
      return ms
    } catch (err) {
      setDurationError(err instanceof Error ? err.message : 'Unable to read audio duration.')
      return undefined
    }
  }

  async function handleFileSelect(file: File) {
    setActionError('')
    setStatusMessage('')
    const lower = file.name.toLowerCase()
    if (!SUPPORTED_LYRICS_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      setActionError(
        `Unsupported file "${file.name}". Choose ${SUPPORTED_LYRICS_EXTENSIONS.join(', ')}.`,
      )
      return
    }
    if (file.size > 750 * 1024) {
      setActionError('Lyrics file must be smaller than 750 KB.')
      return
    }

    setReadingFile(true)
    try {
      const [rawText, durationMS] = await Promise.all([file.text(), resolveTrackDurationIfNeeded()])
      const next = analyzeLyricsImport({
        source: rawText,
        filename: file.name,
        durationMS,
        languageOverride: languageInput !== 'und' ? languageInput : undefined,
      })
      setSourceText(rawText)
      setSourceFilename(file.name)
      setLanguageInput(next.languageCode)
      setAnalysis(next)
      setShowAllCues(false)
      setPreviewTimeMS(0)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to read lyrics file.')
    } finally {
      setReadingFile(false)
    }
  }

  async function handlePasteImport() {
    setActionError('')
    setStatusMessage('')
    if (!pasteText.trim()) {
      setActionError('Paste plain or synchronized lyrics first.')
      return
    }
    setReadingFile(true)
    try {
      const durationMS = await resolveTrackDurationIfNeeded()
      const next = analyzeLyricsImport({
        source: pasteText,
        durationMS,
        languageOverride: languageInput !== 'und' ? languageInput : undefined,
      })
      setSourceText(pasteText)
      setSourceFilename(undefined)
      setLanguageInput(next.languageCode)
      setAnalysis(next)
      setShowAllCues(false)
      setPreviewTimeMS(0)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to parse pasted lyrics.')
    } finally {
      setReadingFile(false)
    }
  }

  function handleLanguageChange(nextCode: string) {
    setLanguageInput(nextCode)
    if (!analysis) return
    const trimmed = nextCode.trim() || 'und'
    if (analysis.lyricsType === 'PLAIN') {
      const valid = /^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/.test(trimmed)
      setAnalysis((prev) =>
        prev
          ? {
              ...prev,
              languageCode: trimmed,
              payload: valid
                ? {
                    lyrics_type: 'PLAIN',
                    language_code: trimmed.toLowerCase(),
                    plain_lyrics: prev.plainLyrics,
                    synced_lines: [],
                  }
                : null,
              issues: valid
                ? []
                : [{ cueIndex: null, cueID: null, code: 'UNSUPPORTED_TIMING', message: 'Invalid BCP-47 language code.' }],
              summaryError: valid ? '' : 'Invalid BCP-47 language code.',
            }
          : null,
      )
      return
    }
    setAnalysis((prev) =>
      prev
        ? analyzeLyricsImport({
            source: sourceText,
            filename: sourceFilename,
            durationMS: prev.trackDurationMS,
            languageOverride: trimmed,
          })
        : null,
    )
  }

  function handleClearImport() {
    setAnalysis(null)
    setSourceText('')
    setSourceFilename(undefined)
    setActionError('')
    setStatusMessage('')
    setPreviewTimeMS(0)
    setShowAllCues(false)
  }

  async function handleConfirmSave() {
    if (!analysis || !analysis.payload || analysis.issues.length > 0 || !onConfirmSave) return
    setActionError('')
    setStatusMessage('')
    setSaving(true)
    try {
      const encodedBytes = new TextEncoder().encode(JSON.stringify(analysis.payload)).byteLength
      if (encodedBytes > 950 * 1024) {
        throw new Error('Converted lyrics exceed the 950 KB upload limit.')
      }
      await onConfirmSave(analysis.payload)
      setStatusMessage('Lyrics confirmed and saved.')
      setAnalysis(null)
      setSourceText('')
      setSourceFilename(undefined)
      setPasteText('')
      setShowPasteBox(false)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save imported lyrics.')
    } finally {
      setSaving(false)
    }
  }

  const activePreviewLineIndex = useMemo(() => {
    const lines = analysis?.payload?.synced_lines ?? []
    if (lines.length === 0) return -1
    let active = -1
    for (let i = 0; i < lines.length; i++) {
      if (lines[i]!.time_ms <= previewTimeMS) active = i
      else break
    }
    if (active >= 0) {
      const activeLine = lines[active]!
      if (activeLine.end_ms !== undefined && previewTimeMS >= activeLine.end_ms) {
        return -1
      }
    }
    return active
  }, [analysis?.payload?.synced_lines, previewTimeMS])

  const issuesByCueIndex = useMemo(() => {
    const map = new Map<number, ImportTimingIssue[]>()
    if (!analysis) return map
    for (const issue of analysis.issues) {
      if (issue.cueIndex !== null) {
        const list = map.get(issue.cueIndex) ?? []
        list.push(issue)
        map.set(issue.cueIndex, list)
      }
    }
    return map
  }, [analysis])

  const globalIssues = useMemo(
    () => (analysis ? analysis.issues.filter((issue) => issue.cueIndex === null) : []),
    [analysis],
  )

  const affectedCueIndices = useMemo(() => {
    if (!analysis) return []
    const set = new Set<number>()
    for (const issue of analysis.issues) {
      if (issue.cueIndex !== null) set.add(issue.cueIndex)
      if (issue.relatedCueIndex !== undefined) set.add(issue.relatedCueIndex)
    }
    return [...set].sort((a, b) => a - b)
  }, [analysis])

  const cuesToEdit = useMemo(() => {
    if (!analysis) return []
    if (showAllCues) return analysis.cues.map((cue, index) => ({ cue, index }))
    return affectedCueIndices
      .map((index) => ({ cue: analysis.cues[index], index }))
      .filter((entry): entry is { cue: ImportedCue; index: number } => Boolean(entry.cue))
  }, [affectedCueIndices, analysis, showAllCues])

  const isBusy = disabled || readingFile || saving

  return (
    <div className="upload-form-section lyrics-importer-panel">
      <div className="lyrics-importer-header">
        <div>
          <h3>{mode === 'upload' ? 'Lyrics (optional)' : 'Import or paste lyrics'}</h3>
          <p>
            Upload JSON, LRC, Word LRC, SRT, WebVTT, ASS, TTML, or plain .txt — or paste plain
            or timed lyrics. Preview against your audio before saving.
          </p>
        </div>
        {detectedDurationMS !== undefined && detectedDurationMS > 0 && (
          <span className="lyrics-importer-duration-pill">
            Track duration: {formatLyricsTimestampMS(detectedDurationMS)}
          </span>
        )}
      </div>

      <div className="lyrics-importer-controls">
        <label className="lyrics-importer-file-label">
          <span>Choose lyrics file</span>
          <input
            type="file"
            accept={SUPPORTED_LYRICS_ACCEPT}
            disabled={isBusy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void handleFileSelect(file)
            }}
          />
        </label>

        <button
          type="button"
          className="lyrics-importer-secondary-btn"
          disabled={isBusy}
          onClick={() => setShowPasteBox((cur) => !cur)}
        >
          {showPasteBox ? 'Hide paste box' : 'Paste lyrics'}
        </button>

        {analysis && (
          <button
            type="button"
            className="lyrics-importer-link-btn"
            disabled={isBusy}
            onClick={handleClearImport}
          >
            {mode === 'manage' && hasExistingLyrics ? 'Cancel & keep existing' : 'Clear import'}
          </button>
        )}
      </div>

      {showPasteBox && (
        <div className="lyrics-importer-paste-box">
          <label>
            <span>Paste plain or synchronized lyrics</span>
            <textarea
              rows={6}
              value={pasteText}
              disabled={isBusy}
              placeholder="Paste plain lyrics (one line per line), LRC, Word LRC, SRT, VTT, ASS, TTML, or JSON..."
              onChange={(event) => setPasteText(event.target.value)}
            />
          </label>
          <div className="lyrics-importer-paste-actions">
            <button
              type="button"
              className="lyrics-importer-secondary-btn"
              disabled={isBusy || !pasteText.trim()}
              onClick={() => void handlePasteImport()}
            >
              Preview pasted lyrics
            </button>
          </div>
        </div>
      )}

      {durationError && (
        <p className="lyrics-importer-note" role="status">
          {durationError}
        </p>
      )}

      {mode === 'upload' && !audioSource && analysis && analysis.lyricsType === 'SYNCED' && (
        <p className="lyrics-importer-note" role="status">
          Choose your audio file above to verify cue timings and preview playback against the actual track.
        </p>
      )}

      {readingFile && (
        <p className="lyrics-importer-note" role="status">
          Analyzing lyrics and track timing…
        </p>
      )}

      {actionError && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}

      {statusMessage && (
        <p className="lyrics-importer-success" role="status">
          {statusMessage}
        </p>
      )}

      {analysis && (
        <div className="lyrics-importer-review">
          <div className="lyrics-importer-summary-bar">
            <span className="lyrics-importer-badge">{analysis.formatLabel}</span>
            <span className="lyrics-importer-badge">
              {analysis.lyricsType === 'PLAIN'
                ? 'Plain lyrics'
                : analysis.hasWordTiming
                  ? 'Word-synced'
                  : 'Line-synced'}
            </span>
            {analysis.lyricsType === 'SYNCED' && (
              <span className="lyrics-importer-badge">{analysis.cues.length} cues</span>
            )}
            {sourceFilename && <span className="lyrics-importer-filename">{sourceFilename}</span>}
            <label className="lyrics-importer-lang-field">
              <span>Language</span>
              <input
                type="text"
                value={languageInput}
                maxLength={35}
                disabled={isBusy}
                onChange={(event) => handleLanguageChange(event.target.value)}
              />
            </label>
          </div>

          {analysis.issues.length > 0 && (
            <div className="lyrics-importer-issues-box" role="alert">
              <div className="lyrics-importer-issues-top">
                <div>
                  <strong>
                    {analysis.issues.length === 1
                      ? '1 timing issue needs correction before saving'
                      : `${analysis.issues.length} timing issues need correction before saving`}
                  </strong>
                  <p>{analysis.summaryError}</p>
                </div>
                {analysis.cues.length > 0 && (
                  <div className="lyrics-importer-issues-actions">
                    <button
                      type="button"
                      className="lyrics-importer-secondary-btn"
                      disabled={isBusy}
                      onClick={() => setAnalysis((cur) => (cur ? autoResolveCueTimings(cur) : cur))}
                    >
                      Auto-resolve overlaps &amp; clamp to track
                    </button>
                    <button
                      type="button"
                      className="lyrics-importer-link-btn"
                      disabled={isBusy}
                      onClick={() => setShowAllCues((cur) => !cur)}
                    >
                      {showAllCues ? 'Show affected cues only' : `Edit all ${analysis.cues.length} cues`}
                    </button>
                  </div>
                )}
              </div>

              {globalIssues.map((issue, idx) => (
                <p key={`global-${idx}`} className="lyrics-importer-cue-error">
                  {issue.message}
                </p>
              ))}

              <div className="lyrics-importer-cue-list">
                {cuesToEdit.map(({ cue, index }) => (
                  <CueCorrectionRow
                    key={`${cue.id}:${cue.startMS ?? 'x'}:${cue.endMS ?? 'x'}:${cue.text}`}
                    cue={cue}
                    index={index}
                    issues={issuesByCueIndex.get(index) ?? []}
                    disabled={isBusy}
                    onUpdate={(idx, patch) =>
                      setAnalysis((cur) => (cur ? updateImportedCue(cur, idx, patch) : cur))
                    }
                    onRemove={(idx) =>
                      setAnalysis((cur) => (cur ? removeImportedCue(cur, idx) : cur))
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {analysis.issues.length === 0 && analysis.payload && (
            <div className="lyrics-importer-preview-box">
              <div className="lyrics-importer-preview-head">
                <div>
                  <strong>Live preview against track</strong>
                  {mode === 'manage' && hasExistingLyrics && (
                    <p className="lyrics-importer-replace-warning">
                      Existing lyrics stay intact until you click Confirm &amp; replace lyrics.
                    </p>
                  )}
                </div>
                {analysis.lyricsType === 'SYNCED' && analysis.cues.length > 0 && (
                  <button
                    type="button"
                    className="lyrics-importer-link-btn"
                    disabled={isBusy}
                    onClick={() => setShowAllCues((cur) => !cur)}
                  >
                    {showAllCues ? 'Hide cue timing editor' : 'Adjust cue timings'}
                  </button>
                )}
              </div>

              {showAllCues && analysis.cues.length > 0 && (
                <div className="lyrics-importer-cue-list">
                  {analysis.cues.map((cue, index) => (
                    <CueCorrectionRow
                      key={`${cue.id}:${cue.startMS ?? 'x'}:${cue.endMS ?? 'x'}:${cue.text}`}
                      cue={cue}
                      index={index}
                      issues={[]}
                      disabled={isBusy}
                      onUpdate={(idx, patch) =>
                        setAnalysis((cur) => (cur ? updateImportedCue(cur, idx, patch) : cur))
                      }
                      onRemove={(idx) =>
                        setAnalysis((cur) => (cur ? removeImportedCue(cur, idx) : cur))
                      }
                    />
                  ))}
                </div>
              )}

              {previewAudioURL && (
                <audio
                  ref={audioRef}
                  controls
                  src={previewAudioURL}
                  className="lyrics-importer-audio"
                  onTimeUpdate={(event) => {
                    setPreviewTimeMS(Math.max(0, Math.round(event.currentTarget.currentTime * 1000)))
                  }}
                />
              )}

              {analysis.payload.lyrics_type === 'SYNCED' ? (
                <div className="lyrics-importer-synced-preview" aria-label="Imported synced lyrics preview">
                  {analysis.payload.synced_lines.map((line, index) => {
                    const isActive = index === activePreviewLineIndex
                    const isPast = activePreviewLineIndex >= 0 && index < activePreviewLineIndex
                    return (
                      <button
                        key={`${line.time_ms}-${index}`}
                        ref={(el) => {
                          lineRefs.current[index] = el
                        }}
                        type="button"
                        className={[
                          'synced-lyric-line',
                          'lyrics-importer-preview-line',
                          isActive ? 'is-active' : '',
                          isPast ? 'is-past' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => {
                          if (audioRef.current) {
                            audioRef.current.currentTime = line.time_ms / 1000
                            setPreviewTimeMS(line.time_ms)
                          }
                        }}
                      >
                        <span className="lyrics-importer-preview-time">
                          {formatLyricsTimestampMS(line.time_ms)}
                          {line.end_ms ? ` → ${formatLyricsTimestampMS(line.end_ms)}` : ''}
                        </span>
                        <span className="lyrics-importer-preview-text">
                          {line.words?.length
                            ? line.words.map((word, wIdx) => {
                                const wActive =
                                  isActive && previewTimeMS >= word.start_ms && previewTimeMS < word.end_ms
                                const wPast = previewTimeMS >= word.end_ms
                                return (
                                  <span
                                    key={wIdx}
                                    className={[
                                      'lyric-word',
                                      wActive ? 'is-word-active' : '',
                                      wPast ? 'is-word-past' : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' ')}
                                  >
                                    {wIdx > 0 ? ' ' : ''}
                                    {word.text}
                                  </span>
                                )
                              })
                            : line.text}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <pre className="lyrics-importer-plain-preview">{analysis.payload.plain_lyrics}</pre>
              )}

              {mode === 'manage' && (
                <div className="lyrics-importer-confirm-row">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={isBusy}
                    onClick={() => void handleConfirmSave()}
                  >
                    {saving
                      ? 'Saving lyrics…'
                      : hasExistingLyrics
                        ? 'Confirm & replace lyrics'
                        : 'Confirm & save lyrics'}
                  </button>
                  <button
                    type="button"
                    className="lyrics-importer-secondary-btn"
                    disabled={isBusy}
                    onClick={handleClearImport}
                  >
                    {hasExistingLyrics ? 'Cancel & keep existing' : 'Discard'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
