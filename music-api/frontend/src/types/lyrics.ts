export type LyricWord = {
  start_ms: number
  end_ms: number
  text: string
}

export type LyricLine = {
  words?: LyricWord[]
  time_ms: number

  /*
   * Explicit timing range for merged lyric lines.
   * Absent/zero means the line is open-ended and
   * runs until the next line begins.
   */
  end_ms?: number

  text: string
}

export type LyricsType =
  | 'PLAIN'
  | 'SYNCED'
  | 'INSTRUMENTAL'

export type LyricsStatus =
  | 'DRAFT'
  | 'PUBLISHED'

export type LyricsSource =
  | 'ARTIST'
  | 'LABEL'
  | 'ADMIN'
  | 'IMPORT'

export type TrackLyrics = {
  music_id: number
  lyrics_type: LyricsType
  language_code: string
  status: LyricsStatus
  source: LyricsSource
  rights_confirmed: boolean
  published_at: string | null
  plain_lyrics: string
  synced_lines: LyricLine[]
  created_at: string
  updated_at: string
}
