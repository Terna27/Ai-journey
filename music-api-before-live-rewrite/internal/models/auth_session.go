package models

import "time"

// AuthSession represents one revocable authenticated client session.
//
// RefreshTokenHash contains only the server-side cryptographic hash of
// the refresh credential. Raw refresh tokens must never be persisted.
type AuthSession struct {
	ID               string     `json:"id"`
	UserID           int        `json:"user_id"`
	RefreshTokenHash string     `json:"-"`
	DeviceName       *string    `json:"device_name,omitempty"`
	DevicePlatform   *string    `json:"device_platform,omitempty"`
	UserAgent        *string    `json:"user_agent,omitempty"`
	IPAddress        *string    `json:"ip_address,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
	LastUsedAt       time.Time  `json:"last_used_at"`
	ExpiresAt        time.Time  `json:"expires_at"`
	RevokedAt        *time.Time `json:"revoked_at,omitempty"`
}

// IsActive reports whether the session is usable at the supplied time.
func (s AuthSession) IsActive(now time.Time) bool {
	return s.RevokedAt == nil && now.Before(s.ExpiresAt)
}
