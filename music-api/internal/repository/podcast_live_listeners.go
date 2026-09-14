package repository

import (
	"context"

	"music-api/internal/models"
)

// -----------------------------------------------------------------
// Live listener entries (Phase 4.4C)
// -----------------------------------------------------------------

// RecordLiveListenerEntry persists one token-authorized listener
// entry for a live session.
//
// The caller (PodcastLiveService.GetListenerToken) only invokes
// this AFTER a listener token has been successfully minted for a
// joinable session, and never for the session's own host. The
// row is an append-only event: repeated token requests from the
// same authenticated user append entries, and unique-listener
// metrics deduplicate by user_id (or anonymous identity) at
// aggregation time.
//
// This is a best-effort analytics write for the service: an
// error here must not fail the token response, only be logged.
func (r *PodcastLiveRepository) RecordLiveListenerEntry(
	ctx context.Context,
	entry models.PodcastLiveListenerEntry,
) error {
	_, err := r.db.Exec(
		ctx,
		`
			INSERT INTO podcast_live_listeners (
				live_session_id,
				user_id,
				anonymous_identity,
				recorded_at
			) VALUES ($1, $2, $3, $4)
		`,
		entry.LiveSessionID,
		entry.UserID,
		entry.AnonymousIdentity,
		entry.RecordedAt,
	)

	return err
}
