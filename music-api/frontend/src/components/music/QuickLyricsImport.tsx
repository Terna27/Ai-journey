import { useState } from 'react'
import { saveTrackLyrics } from '../../lib/api'
import { getAudioDurationMS, readLyricsFile } from '../../lib/lyricsImport'
import type { TrackLyrics } from '../../types/lyrics'

type Props = {
  musicID: number
  audioURL: string
  token: string
  disabled?: boolean
  onBusyChange: (busy: boolean) => void
  onSaved: (lyrics: TrackLyrics) => void
}

export default function QuickLyricsImport({ musicID, audioURL, token, disabled, onSaved, onBusyChange }: Props) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  return <div className="upload-form-section">
    <h3>Import synchronized lyrics</h3>
    <p>Choose the JSON file made from the LRC for this exact audio. Valid lyrics save automatically.</p>
    <label>
      Lyrics JSON
      <input type="file" accept=".json,application/json" disabled={disabled || busy}
        onChange={async event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          setBusy(true); onBusyChange(true); setError(''); setMessage('')
          try {
            const duration = await getAudioDurationMS(audioURL)
            const payload = await readLyricsFile(file, duration)
            const saved = await saveTrackLyrics(musicID, payload, token)
            onSaved(saved)
            setMessage('Lyrics imported and saved. No further editing is needed.')
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Lyrics import failed.')
          } finally { setBusy(false); onBusyChange(false) }
        }} />
    </label>
    {busy && <p role="status">Checking and saving lyrics…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>
}
