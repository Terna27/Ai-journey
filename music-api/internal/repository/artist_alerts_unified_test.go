package repository

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func TestArtistAlertCandidatesQuery(t *testing.T) {
	q := artistAlertCandidates

	requiredFragments := []struct {
		name     string
		fragment string
	}{
		{"Followed creators CTE", "WITH followed_creators AS ("},
		{"Artist follows source", "FROM artist_follows f"},
		{"Reel user follows source", "FROM reel_user_follows rf"},
		{"Union all between follow sources", "UNION ALL"},
		{"Effective follows CTE", "effective_follows AS ("},
		{"Self-follow exclusion", "WHERE creator_user_id <> $1"},
		{"Follower deduplication grouping", "GROUP BY creator_user_id"},
		{"Earliest follow timestamp aggregation", "MIN(created_at) AS followed_at"},
		{"User join for creator profile", "JOIN users u ON u.id=ef.creator_user_id"},
		{"Left join artists for stage name", "LEFT JOIN artists a ON a.user_id=ef.creator_user_id"},
		{"Display name fallback to user name", "COALESCE(a.name, u.name)"},
		{"Episode and podcast artwork coalescing", "COALESCE(NULLIF(BTRIM(e.artwork_url), ''), p.artwork_url, '')"},
		{"Creator suspension filter", "NOT u.is_suspended"},
		{"Activation and follow timestamp comparison", "l.started_at>=GREATEST(ef.followed_at,pref.activated_at)"},
		{"Live preference check", "pref.live"},
		{"Podcast published check", "p.status='PUBLISHED'"},
		{"Content moderation checks", "NOT p.is_moderated AND NOT e.is_moderated"},
	}

	for _, req := range requiredFragments {
		if !strings.Contains(q, req.fragment) {
			t.Errorf("artistAlertCandidates missing %s (%q)", req.name, req.fragment)
		}
	}

	// Verify absence of epoch fallback
	if strings.Contains(q, "1970-01-01") {
		t.Error("artistAlertCandidates must not contain epoch timestamp fallback (1970-01-01)")
	}
}

func TestArtistAlertFeedJSON(t *testing.T) {
	sampleJSON := `{
		"items": [
			{
				"id": "live:session-uuid-1",
				"kind": "live",
				"artist": "DJ Creator",
				"title": "Evening Chat",
				"at": "2026-11-21T15:00:00Z",
				"read": false,
				"release_id": 0,
				"session_id": "session-uuid-1",
				"episode_id": 42,
				"podcast_title": "Daily Live",
				"artwork": "https://cdn.salemx.com/cover.jpg",
				"live": true
			},
			{
				"id": "release:100",
				"kind": "release",
				"artist": "DJ Creator",
				"title": "Summer Single",
				"at": "2026-11-21T12:00:00Z",
				"read": true,
				"release_id": 100,
				"session_id": "",
				"episode_id": 0,
				"podcast_title": "",
				"artwork": "https://cdn.salemx.com/single.jpg",
				"live": false
			}
		],
		"unread": 1,
		"releases": true,
		"live": true
	}`

	var feed ArtistAlertFeed
	if err := json.Unmarshal([]byte(sampleJSON), &feed); err != nil {
		t.Fatalf("failed to unmarshal ArtistAlertFeed: %v", err)
	}

	if len(feed.Items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(feed.Items))
	}
	if feed.Unread != 1 {
		t.Fatalf("expected unread count 1, got %d", feed.Unread)
	}
	if !feed.Live || !feed.Releases {
		t.Fatal("expected both live and releases preferences to be true")
	}

	liveItem := feed.Items[0]
	if liveItem.Kind != "live" || !liveItem.Live || liveItem.SessionID != "session-uuid-1" {
		t.Fatalf("unexpected live alert properties: %+v", liveItem)
	}
	if liveItem.Artwork != "https://cdn.salemx.com/cover.jpg" {
		t.Fatalf("unexpected artwork: %q", liveItem.Artwork)
	}

	releaseItem := feed.Items[1]
	if releaseItem.Kind != "release" || releaseItem.Live || releaseItem.ReleaseID != 100 {
		t.Fatalf("unexpected release alert properties: %+v", releaseItem)
	}
}

func TestBackfillMigrationSQLFiles(t *testing.T) {
	upPath := "../../migrations/0066_artist_alert_preferences_backfill.up.sql"
	downPath := "../../migrations/0066_artist_alert_preferences_backfill.down.sql"

	upContent, err := os.ReadFile(upPath)
	if err != nil {
		t.Fatalf("failed to read 0066 up migration: %v", err)
	}
	if !strings.Contains(string(upContent), "INSERT INTO artist_alert_preferences") {
		t.Errorf("0066 up migration missing INSERT INTO artist_alert_preferences")
	}
	if !strings.Contains(string(upContent), "u.created_at") {
		t.Errorf("0066 up migration must use u.created_at for activated_at")
	}
	if !strings.Contains(string(upContent), "ON CONFLICT (user_id) DO NOTHING") {
		t.Errorf("0066 up migration missing ON CONFLICT DO NOTHING")
	}

	downContent, err := os.ReadFile(downPath)
	if err != nil {
		t.Fatalf("failed to read 0066 down migration: %v", err)
	}
	if len(downContent) == 0 {
		t.Errorf("0066 down migration is empty")
	}
}
