package models

import "time"

type PlaylistMember struct {
	UserID   int       `json:"user_id"`
	Name     string    `json:"name"`
	IsOwner  bool      `json:"is_owner"`
	JoinedAt time.Time `json:"joined_at"`
}
type PlaylistCollaboration struct {
	Enabled bool             `json:"enabled"`
	IsOwner bool             `json:"is_owner"`
	Members []PlaylistMember `json:"members"`
}
type PlaylistInvite struct {
	Code      string    `json:"code"`
	ExpiresAt time.Time `json:"expires_at"`
}
