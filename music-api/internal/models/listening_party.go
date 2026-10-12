package models

import "time"

type PartyMember struct {
	UserID int    `json:"user_id"`
	Name   string `json:"name"`
	IsHost bool   `json:"is_host"`
}
type PartyEvent struct {
	Count     int       `json:"count"`
	ID        int64     `json:"id"`
	UserID    int       `json:"user_id"`
	Name      string    `json:"name"`
	Kind      string    `json:"kind"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
}
type ListeningParty struct {
	Social        any           `json:"social"`
	ID            string        `json:"id"`
	Title         string        `json:"title"`
	HostUserID    int           `json:"host_user_id"`
	Queue         []Music       `json:"queue"`
	CurrentIndex  int           `json:"current_index"`
	PositionMS    int64         `json:"position_ms"`
	IsPlaying     bool          `json:"is_playing"`
	Revision      int64         `json:"revision"`
	ServerTime    time.Time     `json:"server_time"`
	ExpiresAt     *time.Time    `json:"expires_at"`
	HostConnected bool          `json:"host_connected"`
	Members       []PartyMember `json:"members"`
	Events        []PartyEvent  `json:"events"`
}
type PartyControl struct {
	Kind       string `json:"kind"`
	Revision   int64  `json:"revision"`
	PositionMS int64  `json:"position_ms"`
	Index      int    `json:"index"`
}
