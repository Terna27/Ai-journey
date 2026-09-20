package models

import "time"

// AdminAuditEntry is one immutable record of a sensitive admin
// action, enriched with the acting admin's display fields.
type AdminAuditEntry struct {
	ID int64 `json:"id"`

	ActorUserID int `json:"actor_user_id"`

	ActorName  string `json:"actor_name"`
	ActorEmail string `json:"actor_email"`

	Action     string `json:"action"`
	TargetType string `json:"target_type"`
	TargetID   string `json:"target_id"`

	Metadata map[string]any `json:"metadata"`

	CreatedAt time.Time `json:"created_at"`
}

// AdminAuditListFilters describes the query parameters accepted
// by the admin audit log listing.
type AdminAuditListFilters struct {
	Action     string
	TargetType string
	Page       int
	Limit      int
}

// AdminAuditList is the paginated audit log response.
type AdminAuditList struct {
	Entries []AdminAuditEntry `json:"entries"`
	Total   int64             `json:"total"`
	Page    int               `json:"page"`
	Limit   int               `json:"limit"`
}
