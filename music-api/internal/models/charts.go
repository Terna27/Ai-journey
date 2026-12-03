package models

import "time"

const (
	ChartsWindowDays   = 7
	DefaultChartsLimit = 25
	MaxChartsLimit     = 50
	ChartsScopeLabel   = "Signed-in music streams over the past 7 days"
)

// ChartArtist is the safe public artist representation included in Salem-X Charts.
type ChartArtist struct {
	ID              int    `json:"id"`
	Name            string `json:"name"`
	ProfileImageURL string `json:"profile_image_url,omitempty"`
}

// ChartSongEntry represents a single ranked song in the Top Songs chart.
type ChartSongEntry struct {
	Rank            int   `json:"rank"`
	Track           Music `json:"track"`
	StreamCount     int64 `json:"stream_count"`
	TotalListenedMS int64 `json:"total_listened_ms"`
}

// ChartArtistEntry represents a single ranked artist in the Top Artists chart.
type ChartArtistEntry struct {
	Rank            int         `json:"rank"`
	Artist          ChartArtist `json:"artist"`
	StreamCount     int64       `json:"stream_count"`
	TotalListenedMS int64       `json:"total_listened_ms"`
}

// ChartsResult is returned by GET /api/v1/charts.
//
// TopSongs and TopArtists are computed from the same consistent snapshot and
// rolling 7-day [WindowStart, WindowEnd] window anchored at AsOf.
type ChartsResult struct {
	AsOf        time.Time          `json:"as_of"`
	WindowStart time.Time          `json:"window_start"`
	WindowEnd   time.Time          `json:"window_end"`
	WindowDays  int                `json:"window_days"`
	ScopeLabel  string             `json:"scope_label"`
	TopSongs    []ChartSongEntry   `json:"top_songs"`
	TopArtists  []ChartArtistEntry `json:"top_artists"`
}
