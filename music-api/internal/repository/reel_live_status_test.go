package repository

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"music-api/internal/models"
)

// mockRowScanner simulates a database row scanner for scanReelFeedItem in unit tests.
type mockRowScanner struct {
	values []any
}

func (m *mockRowScanner) Scan(dest ...any) error {
	if len(dest) != len(m.values) {
		panic("mockRowScanner: destination count mismatch")
	}
	for i, d := range dest {
		switch target := d.(type) {
		case *int64:
			if v, ok := m.values[i].(int64); ok {
				*target = v
			}
		case **int64:
			if m.values[i] == nil {
				*target = nil
			} else if v, ok := m.values[i].(int64); ok {
				*target = &v
			}
		case *string:
			if v, ok := m.values[i].(string); ok {
				*target = v
			}
		case **string:
			if m.values[i] == nil {
				*target = nil
			} else if v, ok := m.values[i].(string); ok {
				*target = &v
			}
		case *float64:
			if v, ok := m.values[i].(float64); ok {
				*target = v
			}
		case *bool:
			if v, ok := m.values[i].(bool); ok {
				*target = v
			}
		case *time.Time:
			if v, ok := m.values[i].(time.Time); ok {
				*target = v
			}
		case **time.Time:
			if m.values[i] == nil {
				*target = nil
			} else if v, ok := m.values[i].(time.Time); ok {
				*target = &v
			}
		case *models.ReelVisibility:
			if v, ok := m.values[i].(models.ReelVisibility); ok {
				*target = v
			}
		case *models.ReelProcessingStatus:
			if v, ok := m.values[i].(models.ReelProcessingStatus); ok {
				*target = v
			}
		case *models.ReelModerationStatus:
			if v, ok := m.values[i].(models.ReelModerationStatus); ok {
				*target = v
			}
		case *int:
			if v, ok := m.values[i].(int); ok {
				*target = v
			}
		}
	}
	return nil
}

func baseMockValues() []any {
	now := time.Now().UTC()
	return []any{
		int64(100),                          // Reel.ID
		int64(50),                           // Reel.CreatorUserID
		nil,                                 // Reel.ArtistID
		"https://media.salemx.com/reel.mp4", // Reel.VideoURL
		nil,                                 // Reel.VideoPublicID
		nil,                                 // Reel.PosterURL
		nil,                                 // Reel.PosterPublicID
		"Test Reel Caption",                 // Reel.Caption
		nil,                                 // Reel.MusicID
		nil,                                 // Reel.PodcastEpisodeID
		nil,                                 // Reel.LiveSessionID
		int64(30000),                        // Reel.DurationMS
		nil,                                 // Reel.MusicStartMS
		nil,                                 // Reel.MusicEndMS
		1.0,                                 // Reel.MusicVolume
		1.0,                                 // Reel.OriginalAudioVolume
		false,                               // Reel.OriginalAudioMuted
		models.ReelVisibilityPublic,         // Reel.Visibility
		models.ReelProcessingReady,          // Reel.ProcessingStatus
		models.ReelModerationApproved,       // Reel.ModerationStatus
		1,                                   // Reel.RenderAttempts
		nil,                                 // Reel.RenderError
		nil,                                 // Reel.EditManifest
		&now,                                // Reel.PublishedAt
		int64(150),                          // Reel.ViewCount
		int64(25),                           // Reel.LikeCount
		int64(5),                            // Reel.CommentCount
		int64(3),                            // Reel.SaveCount
		int64(2),                            // Reel.ShareCount
		now,                                 // Reel.CreatedAt
		now,                                 // Reel.UpdatedAt
		nil,                                 // Reel.DeletedAt

		int64(50),      // Creator User ID
		"Jane Creator", // Creator Name

		nil, // Artist ID
		nil, // Artist Name
		nil, // Artist ProfileImageURL

		nil, // Music ID
		nil, // Music Title
		nil, // Music ArtistName
		nil, // Music ImageURL
		nil, // Music AudioURL

		false, // Viewer Liked
		false, // Viewer Saved
		false, // Viewer FollowedCreator
	}
}

// 1. Creator currently live (unit test)
func TestScanReelFeedItem_CreatorLive(t *testing.T) {
	vals := baseMockValues()
	sessionID := "11111111-2222-3333-4444-555555555555"
	status := "LIVE"
	episodeID := int64(42)
	episodeTitle := "Acoustic Live Studio Broadcast"
	podcastTitle := "Jane's Music Podcast"
	artworkURL := "https://media.salemx.com/artwork.jpg"
	scheduledAt := time.Now().UTC()
	totalListenerEntries := int64(128)

	vals = append(vals,
		sessionID,
		status,
		episodeID,
		episodeTitle,
		podcastTitle,
		artworkURL,
		scheduledAt,
		totalListenerEntries,
	)

	mock := &mockRowScanner{values: vals}
	item, err := scanReelFeedItem(mock)
	if err != nil {
		t.Fatalf("scanReelFeedItem failed: %v", err)
	}

	if item.LiveBroadcast == nil {
		t.Fatalf("expected LiveBroadcast to be non-nil for live creator")
	}

	if item.LiveBroadcast.SessionID != sessionID {
		t.Errorf("expected session_id %s, got %s", sessionID, item.LiveBroadcast.SessionID)
	}
	if item.LiveBroadcast.Status != "LIVE" {
		t.Errorf("expected status LIVE, got %s", item.LiveBroadcast.Status)
	}
	if item.LiveBroadcast.Title != episodeTitle {
		t.Errorf("expected title %s, got %s", episodeTitle, item.LiveBroadcast.Title)
	}
	if item.LiveBroadcast.EpisodeID != episodeID {
		t.Errorf("expected episodeID %d, got %d", episodeID, item.LiveBroadcast.EpisodeID)
	}
	if item.LiveBroadcast.PodcastTitle != podcastTitle {
		t.Errorf("expected podcastTitle %s, got %s", podcastTitle, item.LiveBroadcast.PodcastTitle)
	}
	if item.LiveBroadcast.TotalListenerEntries != totalListenerEntries {
		t.Errorf("expected totalListenerEntries %d, got %d", totalListenerEntries, item.LiveBroadcast.TotalListenerEntries)
	}

	data, err := json.Marshal(item)
	if err != nil {
		t.Fatalf("failed to marshal item: %v", err)
	}
	jsonStr := string(data)
	if !strings.Contains(jsonStr, `"total_listener_entries":128`) {
		t.Errorf("JSON output did not contain total_listener_entries: %s", jsonStr)
	}
}

// 2. Creator offline (unit test)
func TestScanReelFeedItem_CreatorOffline(t *testing.T) {
	vals := baseMockValues()
	vals = append(vals,
		nil, // liveSessionID
		nil, // liveSessionStatus
		nil, // liveEpisodeID
		nil, // liveEpisodeTitle
		nil, // livePodcastTitle
		nil, // liveArtworkURL
		nil, // liveScheduledStartAt
		int64(0),
	)

	mock := &mockRowScanner{values: vals}
	item, err := scanReelFeedItem(mock)
	if err != nil {
		t.Fatalf("scanReelFeedItem failed: %v", err)
	}

	if item.LiveBroadcast != nil {
		t.Fatalf("expected LiveBroadcast to be nil for offline creator, got %+v", item.LiveBroadcast)
	}

	data, err := json.Marshal(item)
	if err != nil {
		t.Fatalf("failed to marshal item: %v", err)
	}
	jsonStr := string(data)
	if !strings.Contains(jsonStr, `"live_broadcast":null`) {
		t.Errorf("expected live_broadcast:null in JSON output, got: %s", jsonStr)
	}
}

// 3. Creator with scheduled session (unit test)
func TestScanReelFeedItem_CreatorScheduled(t *testing.T) {
	vals := baseMockValues()
	sessionID := "22222222-3333-4444-5555-666666666666"
	status := "SCHEDULED"
	episodeID := int64(99)
	episodeTitle := "Upcoming Album Q&A"
	podcastTitle := "Album Previews"
	artworkURL := "https://media.salemx.com/album.jpg"
	scheduledAt := time.Now().Add(2 * time.Hour).UTC()
	totalListenerEntries := int64(0)

	vals = append(vals,
		sessionID,
		status,
		episodeID,
		episodeTitle,
		podcastTitle,
		artworkURL,
		scheduledAt,
		totalListenerEntries,
	)

	mock := &mockRowScanner{values: vals}
	item, err := scanReelFeedItem(mock)
	if err != nil {
		t.Fatalf("scanReelFeedItem failed: %v", err)
	}

	if item.LiveBroadcast == nil {
		t.Fatalf("expected LiveBroadcast to be populated for scheduled session")
	}
	if item.LiveBroadcast.Status != "SCHEDULED" {
		t.Errorf("expected status SCHEDULED, got %s", item.LiveBroadcast.Status)
	}
	if item.LiveBroadcast.Title != episodeTitle {
		t.Errorf("expected title %s, got %s", episodeTitle, item.LiveBroadcast.Title)
	}
	if item.LiveBroadcast.TotalListenerEntries != 0 {
		t.Errorf("expected totalListenerEntries 0, got %d", item.LiveBroadcast.TotalListenerEntries)
	}
}

// 4. SQL predicate integrity test
func TestReelLiveBroadcastQuery_Integrity(t *testing.T) {
	join := reelLiveBroadcastJoin

	// Ended and cancelled sessions must be strictly excluded.
	if !strings.Contains(join, "pls.status IN ('LIVE', 'SCHEDULED')") {
		t.Errorf("reelLiveBroadcastJoin must restrict status to LIVE and SCHEDULED only")
	}

	// Selection predicate must require (pls.status = 'LIVE' OR pls.id = r.live_session_id)
	// so unlinked reels do not leak scheduled sessions when the creator is offline.
	if !strings.Contains(join, "pls.status = 'LIVE'") || !strings.Contains(join, "pls.id = r.live_session_id") {
		t.Errorf("reelLiveBroadcastJoin must contain selection predicate for LIVE or linked live_session_id")
	}

	// Active LIVE sessions must be prioritized over SCHEDULED sessions when multiple sessions exist.
	if !strings.Contains(join, "(pls.status = 'LIVE') DESC") {
		t.Errorf("reelLiveBroadcastJoin must prioritize active LIVE sessions over scheduled sessions")
	}

	// Must resolve by Reel creator user ID.
	if !strings.Contains(join, "pls.host_user_id = r.creator_user_id") {
		t.Errorf("reelLiveBroadcastJoin must correlate with r.creator_user_id")
	}

	// Must use renamed alias live_total_listener_entries
	if !strings.Contains(join, "live_total_listener_entries") {
		t.Errorf("reelLiveBroadcastJoin must use live_total_listener_entries alias")
	}

	// Must limit to 1 row per reel to prevent cartesian product / duplicate reels.
	if !strings.Contains(join, "LIMIT 1") {
		t.Errorf("reelLiveBroadcastJoin must contain LIMIT 1 to prevent duplicate reels")
	}

	// Must check published and unmoderated state.
	if !strings.Contains(join, "p.status = 'PUBLISHED'") || !strings.Contains(join, "NOT p.is_moderated") {
		t.Errorf("reelLiveBroadcastJoin must check published and unmoderated podcast state")
	}
}

// 5. Security & unauthorized data leakage protection
func TestReelLiveBroadcast_NoLeakage(t *testing.T) {
	b := models.ReelLiveBroadcast{
		SessionID:            "test-session-uuid",
		Status:               "LIVE",
		Title:                "Public Live Stream",
		EpisodeID:            123,
		EpisodeTitle:         "Public Live Stream",
		PodcastTitle:         "The Show",
		ScheduledStartAt:     time.Now().UTC(),
		TotalListenerEntries: 10,
	}

	data, err := json.Marshal(b)
	if err != nil {
		t.Fatalf("failed to marshal: %v", err)
	}

	jsonStr := string(data)

	// Ensure private credentials or provider internals never leak
	forbiddenSubstrings := []string{
		"token",
		"provider_room",
		"provider_room_name",
		"provider_room_sid",
		"recording_provider_asset_id",
		"livekit",
		"secret",
	}

	for _, forbidden := range forbiddenSubstrings {
		if strings.Contains(strings.ToLower(jsonStr), forbidden) {
			t.Errorf("security violation: live broadcast payload leaked private field %q: %s", forbidden, jsonStr)
		}
	}
}

// 6. Focused PostgreSQL integration test against a disposable test database.
// Guarded by TEST_DATABASE_URL and validates the actual lateral query against PostgreSQL.
func TestReelLiveBroadcast_PostgresIntegration(t *testing.T) {
	pool, ctx, schema := setupDisposableTestDB(t)

	// Build minimal isolated schema for feed and live broadcast verification
	fixtureSQL := fmt.Sprintf(`
		SET search_path TO %s;

		CREATE TABLE users (
			id BIGINT PRIMARY KEY,
			name TEXT NOT NULL
		);

		CREATE TABLE artists (
			id BIGINT PRIMARY KEY,
			user_id BIGINT UNIQUE,
			name TEXT NOT NULL,
			profile_image_url TEXT
		);

		CREATE TABLE music (
			id BIGINT PRIMARY KEY,
			song_title TEXT NOT NULL,
			artist_name TEXT NOT NULL,
			image_url TEXT,
			audio_url TEXT
		);

		CREATE TABLE podcasts (
			id BIGINT PRIMARY KEY,
			owner_user_id BIGINT NOT NULL,
			title TEXT NOT NULL,
			artwork_url TEXT,
			status TEXT NOT NULL DEFAULT 'PUBLISHED',
			is_moderated BOOLEAN NOT NULL DEFAULT FALSE
		);

		CREATE TABLE podcast_episodes (
			id BIGINT PRIMARY KEY,
			podcast_id BIGINT NOT NULL,
			title TEXT NOT NULL,
			artwork_url TEXT,
			status TEXT NOT NULL DEFAULT 'PUBLISHED',
			is_moderated BOOLEAN NOT NULL DEFAULT FALSE
		);

		CREATE TABLE podcast_live_sessions (
			id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
			episode_id BIGINT NOT NULL,
			host_user_id BIGINT NOT NULL,
			status TEXT NOT NULL,
			scheduled_start_at TIMESTAMPTZ NOT NULL,
			started_at TIMESTAMPTZ,
			ended_at TIMESTAMPTZ
		);

		CREATE TABLE podcast_live_listeners (
			id BIGSERIAL PRIMARY KEY,
			live_session_id UUID NOT NULL,
			user_id BIGINT,
			anonymous_identity TEXT,
			recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);

		CREATE TABLE reels (
			id BIGSERIAL PRIMARY KEY,
			creator_user_id BIGINT NOT NULL,
			artist_id BIGINT,
			video_url TEXT NOT NULL,
			video_public_id TEXT,
			poster_url TEXT,
			poster_public_id TEXT,
			caption TEXT,
			music_id BIGINT,
			podcast_episode_id BIGINT,
			live_session_id UUID,
			duration_ms BIGINT NOT NULL DEFAULT 30000,
			music_start_ms BIGINT,
			music_end_ms BIGINT,
			music_volume DOUBLE PRECISION NOT NULL DEFAULT 1.0,
			original_audio_volume DOUBLE PRECISION NOT NULL DEFAULT 1.0,
			original_audio_muted BOOLEAN NOT NULL DEFAULT FALSE,
			visibility VARCHAR(20) NOT NULL DEFAULT 'PUBLIC',
			processing_status VARCHAR(20) NOT NULL DEFAULT 'READY',
			moderation_status VARCHAR(20) NOT NULL DEFAULT 'APPROVED',
			render_attempts INT NOT NULL DEFAULT 0,
			render_error TEXT,
			edit_manifest JSONB,
			published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			view_count BIGINT NOT NULL DEFAULT 0,
			like_count BIGINT NOT NULL DEFAULT 0,
			comment_count BIGINT NOT NULL DEFAULT 0,
			save_count BIGINT NOT NULL DEFAULT 0,
			share_count BIGINT NOT NULL DEFAULT 0,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			deleted_at TIMESTAMPTZ
		);

		CREATE TABLE reel_likes (reel_id BIGINT, user_id BIGINT, PRIMARY KEY (reel_id, user_id));
		CREATE TABLE reel_saves (reel_id BIGINT, user_id BIGINT, PRIMARY KEY (reel_id, user_id));
		CREATE TABLE artist_follows (user_id BIGINT, artist_id BIGINT, PRIMARY KEY (user_id, artist_id));
		CREATE TABLE reel_user_follows (follower_user_id BIGINT, followed_user_id BIGINT, PRIMARY KEY (follower_user_id, followed_user_id));

		-- Insert users: 1 (Live), 2 (Scheduled only), 3 (Linked Scheduled), 4 (Linked Ended), 5 (Unrelated)
		INSERT INTO users (id, name) VALUES
			(1, 'Host Live'),
			(2, 'Host Scheduled Only'),
			(3, 'Host Linked Scheduled'),
			(4, 'Host Linked Ended'),
			(5, 'Different User');

		-- Insert podcasts & episodes
		INSERT INTO podcasts (id, owner_user_id, title) VALUES
			(1, 1, 'Podcast 1'),
			(2, 2, 'Podcast 2'),
			(3, 3, 'Podcast 3'),
			(4, 4, 'Podcast 4');

		INSERT INTO podcast_episodes (id, podcast_id, title, status) VALUES
			(1, 1, 'Episode 1 Live', 'LIVE'),
			(2, 2, 'Episode 2 Scheduled', 'SCHEDULED'),
			(3, 3, 'Episode 3 Scheduled', 'SCHEDULED'),
			(4, 4, 'Episode 4 Ended', 'PUBLISHED');

		-- Live sessions
		-- pls1: Host 1 is LIVE
		INSERT INTO podcast_live_sessions (id, episode_id, host_user_id, status, scheduled_start_at, started_at) VALUES
			('11111111-1111-1111-1111-111111111111', 1, 1, 'LIVE', NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '10 minutes');

		-- pls2: Host 2 has only a SCHEDULED session
		INSERT INTO podcast_live_sessions (id, episode_id, host_user_id, status, scheduled_start_at) VALUES
			('22222222-2222-2222-2222-222222222222', 2, 2, 'SCHEDULED', NOW() + INTERVAL '2 hours');

		-- pls3: Host 3 has a SCHEDULED session
		INSERT INTO podcast_live_sessions (id, episode_id, host_user_id, status, scheduled_start_at) VALUES
			('33333333-3333-3333-3333-333333333333', 3, 3, 'SCHEDULED', NOW() + INTERVAL '4 hours');

		-- pls4: Host 4 has an ENDED session
		INSERT INTO podcast_live_sessions (id, episode_id, host_user_id, status, scheduled_start_at, started_at, ended_at) VALUES
			('44444444-4444-4444-4444-444444444444', 4, 4, 'ENDED', NOW() - INTERVAL '2 hours', NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour');

		-- Listener entry for pls1
		INSERT INTO podcast_live_listeners (live_session_id, user_id) VALUES
			('11111111-1111-1111-1111-111111111111', 100),
			('11111111-1111-1111-1111-111111111111', 101);

		-- Reels:
		-- Reel 1: Unlinked Reel + Creator 1 (LIVE) -> Expected: show LIVE
		-- Reel 2: Unlinked Reel + Creator 2 (SCHEDULED only) -> Expected: null
		-- Reel 3: Linked to pls3 (SCHEDULED) -> Expected: show SCHEDULED
		-- Reel 4: Linked to pls4 (ENDED) -> Expected: null
		-- Reel 5: Hosted by User 5, but live_session_id points to pls1 (owned by User 1!) -> Expected: null
		INSERT INTO reels (id, creator_user_id, live_session_id, video_url, published_at) VALUES
			(1, 1, NULL, 'https://media.salemx.com/r1.mp4', NOW() - INTERVAL '5 minutes'),
			(2, 2, NULL, 'https://media.salemx.com/r2.mp4', NOW() - INTERVAL '10 minutes'),
			(3, 3, '33333333-3333-3333-3333-333333333333', 'https://media.salemx.com/r3.mp4', NOW() - INTERVAL '15 minutes'),
			(4, 4, '44444444-4444-4444-4444-444444444444', 'https://media.salemx.com/r4.mp4', NOW() - INTERVAL '20 minutes'),
			(5, 5, '11111111-1111-1111-1111-111111111111', 'https://media.salemx.com/r5.mp4', NOW() - INTERVAL '25 minutes');
	`, schema)

	if _, err := pool.Exec(ctx, fixtureSQL); err != nil {
		t.Fatalf("failed to setup integration test fixtures: %v", err)
	}

	repo := NewReelRepository(pool)

	// 1. Verify Unlinked Reel with LIVE creator session (Reel 1)
	r1, err := repo.GetPublicByID(ctx, 1, nil)
	if err != nil {
		t.Fatalf("GetPublicByID(1) failed: %v", err)
	}
	if r1.LiveBroadcast == nil {
		t.Fatalf("expected Reel 1 to have active LiveBroadcast, got nil")
	}
	if r1.LiveBroadcast.Status != "LIVE" {
		t.Errorf("expected Reel 1 status LIVE, got %s", r1.LiveBroadcast.Status)
	}
	if r1.LiveBroadcast.SessionID != "11111111-1111-1111-1111-111111111111" {
		t.Errorf("expected Reel 1 session ID 11111111-1111-1111-1111-111111111111, got %s", r1.LiveBroadcast.SessionID)
	}
	if r1.LiveBroadcast.TotalListenerEntries != 2 {
		t.Errorf("expected 2 total listener entries, got %d", r1.LiveBroadcast.TotalListenerEntries)
	}

	// 2. Verify Unlinked Reel with only SCHEDULED creator session (Reel 2)
	r2, err := repo.GetPublicByID(ctx, 2, nil)
	if err != nil {
		t.Fatalf("GetPublicByID(2) failed: %v", err)
	}
	if r2.LiveBroadcast != nil {
		t.Errorf("expected Reel 2 LiveBroadcast to be nil (creator is offline, only has future scheduled), got %+v", r2.LiveBroadcast)
	}

	// 3. Verify Reel linked to its SCHEDULED session (Reel 3)
	r3, err := repo.GetPublicByID(ctx, 3, nil)
	if err != nil {
		t.Fatalf("GetPublicByID(3) failed: %v", err)
	}
	if r3.LiveBroadcast == nil {
		t.Fatalf("expected Reel 3 to have LiveBroadcast for its linked scheduled session, got nil")
	}
	if r3.LiveBroadcast.Status != "SCHEDULED" {
		t.Errorf("expected Reel 3 status SCHEDULED, got %s", r3.LiveBroadcast.Status)
	}
	if r3.LiveBroadcast.SessionID != "33333333-3333-3333-3333-333333333333" {
		t.Errorf("expected Reel 3 session ID 33333333-3333-3333-3333-333333333333, got %s", r3.LiveBroadcast.SessionID)
	}

	// 4. Verify Reel linked to an ENDED session (Reel 4)
	r4, err := repo.GetPublicByID(ctx, 4, nil)
	if err != nil {
		t.Fatalf("GetPublicByID(4) failed: %v", err)
	}
	if r4.LiveBroadcast != nil {
		t.Errorf("expected Reel 4 LiveBroadcast to be nil for ended session, got %+v", r4.LiveBroadcast)
	}

	// 5. Verify Reel linked to a session hosted by a DIFFERENT user (Reel 5)
	// Creator 5 linked to session hosted by Creator 1 -> Ownership check must reject it.
	r5, err := repo.GetPublicByID(ctx, 5, nil)
	if err != nil {
		t.Fatalf("GetPublicByID(5) failed: %v", err)
	}
	if r5.LiveBroadcast != nil {
		t.Errorf("expected Reel 5 LiveBroadcast to be nil due to host ownership mismatch, got %+v", r5.LiveBroadcast)
	}

	// 6. Verify feed ordering and cursor pagination remain intact
	feed, err := repo.GetPublicFeed(ctx, nil, nil, 10, nil, "")
	if err != nil {
		t.Fatalf("GetPublicFeed failed: %v", err)
	}
	if len(feed) != 5 {
		t.Fatalf("expected 5 feed items, got %d", len(feed))
	}
	// Verify descending published_at ordering: 1, 2, 3, 4, 5
	for i := 0; i < 5; i++ {
		expectedID := int64(i + 1)
		if feed[i].Reel.ID != expectedID {
			t.Errorf("feed item %d ID = %d, want %d", i, feed[i].Reel.ID, expectedID)
		}
	}

	// Verify pagination cursor from item 2:
	cursorPublishedAt := feed[1].Reel.PublishedAt
	cursorID := feed[1].Reel.ID
	page2, err := repo.GetPublicFeed(ctx, cursorPublishedAt, &cursorID, 10, nil, "")
	if err != nil {
		t.Fatalf("GetPublicFeed page 2 failed: %v", err)
	}
	if len(page2) != 3 {
		t.Fatalf("expected 3 items in page 2, got %d", len(page2))
	}
	if page2[0].Reel.ID != 3 || page2[1].Reel.ID != 4 || page2[2].Reel.ID != 5 {
		t.Errorf("page 2 items unexpected: got IDs %d, %d, %d", page2[0].Reel.ID, page2[1].Reel.ID, page2[2].Reel.ID)
	}
}
