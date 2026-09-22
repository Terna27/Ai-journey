package models

import "time"

type ReelViewSession struct {
	ID int64 `json:"id"`

	ReelID int64 `json:"reel_id"`

	UserID *int `json:"user_id,omitempty"`

	SessionID string `json:"session_id"`

	DurationMS int64 `json:"duration_ms"`
	WatchedMS  int64 `json:"watched_ms"`
	PositionMS int64 `json:"position_ms"`

	Completed bool `json:"completed"`

	ReplayCount int `json:"replay_count"`

	CountedView bool       `json:"counted_view"`
	QualifiedAt *time.Time `json:"qualified_at,omitempty"`

	StartedAt time.Time `json:"started_at"`

	LastProgressAt time.Time `json:"last_progress_at"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
