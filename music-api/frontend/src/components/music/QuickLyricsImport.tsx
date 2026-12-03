import { saveTrackLyrics, type SaveTrackLyricsInput } from '../../lib/api'
import type { TrackLyrics } from '../../types/lyrics'
import LyricsImporterPanel from './LyricsImporterPanel'

type Props = {
  musicID: number
  audioURL: string
  token: string
  disabled?: boolean
  hasExistingLyrics?: boolean
  defaultLanguageCode?: string
  onBusyChange: (busy: boolean) => void
  onSaved: (lyrics: TrackLyrics) => void
}

export default function QuickLyricsImport({
  musicID,
  audioURL,
  token,
  disabled,
  hasExistingLyrics = false,
  defaultLanguageCode = 'und',
  onSaved,
  onBusyChange,
}: Props) {
  async function handleConfirmSave(payload: SaveTrackLyricsInput) {
    onBusyChange(true)
    try {
      const saved = await saveTrackLyrics(musicID, payload, token)
      onSaved(saved)
    } finally {
      onBusyChange(false)
    }
  }

  return (
    <LyricsImporterPanel
      mode="manage"
      audioSource={audioURL || null}
      defaultLanguageCode={defaultLanguageCode}
      hasExistingLyrics={hasExistingLyrics}
      disabled={disabled}
      onConfirmSave={handleConfirmSave}
    />
  )
}
