package models

type Mood struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description"`
	IsActive    bool   `json:"is_active"`
	SortOrder   int    `json:"sort_order"`
	TrackCount  int64  `json:"track_count"`
}

type MoodTracksResult struct {
	Mood   Mood    `json:"mood"`
	Tracks []Music `json:"tracks"`
}
