package models

import "time"

type LyricsType string

const (
	LyricsTypePlain        LyricsType = "PLAIN"
	LyricsTypeSynced       LyricsType = "SYNCED"
	LyricsTypeInstrumental LyricsType = "INSTRUMENTAL"
)

type LyricsStatus string

const (
	LyricsStatusDraft     LyricsStatus = "DRAFT"
	LyricsStatusPublished LyricsStatus = "PUBLISHED"
)

type LyricsSource string

const (
	LyricsSourceArtist LyricsSource = "ARTIST"
	LyricsSourceLabel  LyricsSource = "LABEL"
	LyricsSourceAdmin  LyricsSource = "ADMIN"
	LyricsSourceImport LyricsSource = "IMPORT"
)

// LyricLine represents one synchronized lyric line.
//
// TimeMS is measured from the beginning of the audio track
// in milliseconds.
//
// EndMS optionally records an explicit timing range.
// Zero means the line is open-ended and runs until the
// next synchronized line begins.
type LyricWord struct {
	StartMS int64  `json:"start_ms"`
	EndMS   int64  `json:"end_ms"`
	Text    string `json:"text"`
}

type LyricLine struct {
	Words  []LyricWord `json:"words,omitempty"`
	TimeMS int64       `json:"time_ms"`
	EndMS  int64       `json:"end_ms,omitempty"`
	Text   string      `json:"text"`
}

// TrackLyrics is intentionally separate from Music so
// discovery/search/playlist responses do not carry large
// lyric bodies.
//
// PublishedAt is nil while the lyrics are still a draft.
type TrackLyrics struct {
	MusicID int `json:"music_id"`

	LyricsType LyricsType `json:"lyrics_type"`

	LanguageCode string `json:"language_code"`

	Status LyricsStatus `json:"status"`

	Source LyricsSource `json:"source"`

	RightsConfirmed bool `json:"rights_confirmed"`

	PublishedAt *time.Time `json:"published_at"`

	PlainLyrics string `json:"plain_lyrics"`

	SyncedLines []LyricLine `json:"synced_lines"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
