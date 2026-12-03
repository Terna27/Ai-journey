package repository

import (
	"context"
	"os"
	"testing"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestNormalizeChartsLimit(t *testing.T) {
	if got := normalizeChartsLimit(0); got != models.DefaultChartsLimit {
		t.Fatalf("expected %d, got %d", models.DefaultChartsLimit, got)
	}
	if got := normalizeChartsLimit(-5); got != models.DefaultChartsLimit {
		t.Fatalf("expected %d, got %d", models.DefaultChartsLimit, got)
	}
	if got := normalizeChartsLimit(12); got != 12 {
		t.Fatalf("expected 12, got %d", got)
	}
	if got := normalizeChartsLimit(999); got != models.MaxChartsLimit {
		t.Fatalf("expected %d, got %d", models.MaxChartsLimit, got)
	}
}

// TestSalemXChartsAggregationAndRules verifies ranking, rolling 7-day windowing,
// tie-breaking, duplicate update idempotency, catalog visibility, and artist ID
// aggregation against an isolated temporary PostgreSQL schema.
func TestSalemXChartsAggregationAndRules(t *testing.T) {
	url := os.Getenv("CHARTS_TEST_DATABASE_URL")
	if url == "" {
		url = os.Getenv("TEST_DATABASE_URL")
	}
	if url == "" {
		t.Skip("set CHARTS_TEST_DATABASE_URL for PostgreSQL integration test")
	}

	config, err := ValidateTestDatabaseURL(url)
	if err != nil {
		t.Fatalf("database test safety violation: %v", err)
	}

	ctx := context.Background()
	schemaName, err := GenerateIsolatedTestSchemaName()
	if err != nil {
		t.Fatalf("failed to generate isolated test schema: %v", err)
	}

	config.MaxConns = 1
	if config.ConnConfig.RuntimeParams == nil {
		config.ConnConfig.RuntimeParams = map[string]string{}
	}
	config.ConnConfig.RuntimeParams["search_path"] = schemaName

	// First create the isolated schema before pool connections default search_path to it.
	setupPool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := setupPool.Exec(ctx, `CREATE SCHEMA IF NOT EXISTS `+schemaName); err != nil {
		setupPool.Close()
		t.Fatal(err)
	}
	setupPool.Close()

	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_, _ = pool.Exec(ctx, `SET search_path TO "$user", public`)
		_, _ = pool.Exec(ctx, `DROP SCHEMA IF EXISTS `+schemaName+` CASCADE`)
		pool.Close()
	}()

	_, err = pool.Exec(ctx, `
		CREATE TABLE users (
			id INTEGER PRIMARY KEY
		);
		CREATE TABLE artists (
			id INTEGER PRIMARY KEY,
			name TEXT NOT NULL,
			profile_image_url TEXT NOT NULL DEFAULT '',
			is_moderated BOOLEAN NOT NULL DEFAULT FALSE
		);
		CREATE TABLE releases (
			id INTEGER PRIMARY KEY,
			is_published BOOLEAN NOT NULL DEFAULT TRUE,
			is_moderated BOOLEAN NOT NULL DEFAULT FALSE,
			release_date TIMESTAMPTZ
		);
		CREATE TABLE music (
			id INTEGER PRIMARY KEY,
			artist_id INTEGER REFERENCES artists(id),
			release_id INTEGER REFERENCES releases(id),
			track_number INTEGER,
			artist_name TEXT NOT NULL DEFAULT '',
			song_title TEXT NOT NULL DEFAULT '',
			genre TEXT NOT NULL DEFAULT '',
			image_url TEXT NOT NULL DEFAULT '',
			image_public_id TEXT NOT NULL DEFAULT '',
			audio_url TEXT NOT NULL DEFAULT '',
			audio_public_id TEXT NOT NULL DEFAULT '',
			data_saver_audio_url TEXT,
			data_saver_source_audio_url TEXT,
			data_saver_source_audio_public_id TEXT,
			audio_key TEXT NOT NULL DEFAULT '',
			likes INTEGER NOT NULL DEFAULT 0,
			loves INTEGER NOT NULL DEFAULT 0,
			rating FLOAT NOT NULL DEFAULT 0,
			date_posted TIMESTAMPTZ NOT NULL DEFAULT NOW(),
			is_moderated BOOLEAN NOT NULL DEFAULT FALSE
		);
	`)
	if err != nil {
		t.Fatal(err)
	}

	migrationSQL, err := os.ReadFile("../../migrations/0014_playback_tracking.up.sql")
	if err != nil {
		t.Fatalf("read 0014_playback_tracking.up.sql: %v", err)
	}
	if _, err := pool.Exec(ctx, string(migrationSQL)); err != nil {
		t.Fatalf("apply playback tracking migration: %v", err)
	}

	baseAsOf := time.Date(2026, 12, 3, 12, 0, 0, 0, time.UTC)

	if _, err := pool.Exec(ctx, `
		INSERT INTO users (id) VALUES (101), (102), (103), (104);

		-- Two distinct artists sharing display name "Grace" must NOT merge, plus Artist 2 & Artist 4 (moderated)
		INSERT INTO artists (id, name, profile_image_url, is_moderated) VALUES
			(1, 'Grace', 'https://media.salemx.com.ng/artist1.jpg', FALSE),
			(2, 'Toby', 'https://media.salemx.com.ng/artist2.jpg', FALSE),
			(3, 'Grace', 'https://media.salemx.com.ng/artist3.jpg', FALSE),
			(4, 'Hidden Artist', 'https://media.salemx.com.ng/artist4.jpg', TRUE);
	`); err != nil {
		t.Fatal(err)
	}

	if _, err := pool.Exec(ctx, `
		INSERT INTO releases (id, is_published, is_moderated, release_date) VALUES
			(10, TRUE, FALSE, $1::timestamptz - INTERVAL '30 days'),
			(11, FALSE, FALSE, $1::timestamptz - INTERVAL '5 days'),
			(12, TRUE, FALSE, $1::timestamptz + INTERVAL '2 days');
	`, baseAsOf); err != nil {
		t.Fatal(err)
	}

	if _, err := pool.Exec(ctx, `
		INSERT INTO music (id, artist_id, release_id, artist_name, song_title, genre, audio_url) VALUES
			(100, 1, 10, 'Grace', 'Initial Leader', 'Gospel', 'https://cdn.example/100.mp3'),
			(101, 2, 10, 'Toby', 'Challenger Song', 'Afrobeat', 'https://cdn.example/101.mp3'),
			(102, 3, 10, 'Grace', 'Tie Low Duration', 'Afrobeat', 'https://cdn.example/102.mp3'),
			(103, 1, 10, 'Grace', 'Tie High Duration', 'Gospel', 'https://cdn.example/103.mp3'),
			(104, 2, 10, 'Toby', 'Tie Stable Lower ID', 'Afrobeat', 'https://cdn.example/104.mp3'),
			(105, 3, 10, 'Grace', 'Tie Stable Higher ID', 'Afrobeat', 'https://cdn.example/105.mp3'),
			(106, NULL, NULL, 'Unlinked Artist', 'Unlinked Track', 'Highlife', 'https://cdn.example/106.mp3'),
			(107, 1, 10, 'Grace', 'Zero Play Track', 'Gospel', 'https://cdn.example/107.mp3'),
			(108, 1, 11, 'Grace', 'Unpublished Release Track', 'Gospel', 'https://cdn.example/108.mp3'),
			(109, 1, 12, 'Grace', 'Future Release Track', 'Gospel', 'https://cdn.example/109.mp3'),
			(110, 4, 10, 'Hidden Artist', 'Moderated Artist Track', 'Gospel', 'https://cdn.example/110.mp3'),
			(111, 2, 10, 'Toby', 'No Audio Track', 'Afrobeat', '   '),
			(112, 1, 10, 'Grace', 'No Sessions At All', 'Gospel', 'https://cdn.example/112.mp3');
	`); err != nil {
		t.Fatal(err)
	}

	if _, err := pool.Exec(ctx, `UPDATE music SET is_moderated = TRUE WHERE id = 111`); err != nil {
		t.Fatal(err)
	}

	insertSession := func(uuidSuffix string, userID, musicID int, qualified bool, qualifiedAt *time.Time, listenedMS int64) {
		t.Helper()
		sessionID := "00000000-0000-4000-8000-" + uuidSuffix
		_, err := pool.Exec(ctx, `
			INSERT INTO playback_sessions (
				id, user_id, music_id, duration_ms, position_ms, listened_ms, qualified, qualified_at
			) VALUES ($1::uuid, $2, $3, 200000, $6, $6, $4, $5)
		`, sessionID, userID, musicID, qualified, qualifiedAt, listenedMS)
		if err != nil {
			t.Fatalf("insert session %s: %v", sessionID, err)
		}
	}

	withinWindowA := baseAsOf.Add(-6 * 24 * time.Hour)
	withinWindowB := baseAsOf.Add(-2 * time.Hour)
	agedOut := baseAsOf.Add(-7*24*time.Hour - time.Second)
	futureStream := baseAsOf.Add(1 * time.Hour)

	// 1. Track 100 starts as #1 with 2 qualified streams (100_000ms total); also has an aged-out stream & unqualified play.
	insertSession("000000000001", 101, 100, true, &withinWindowA, 50_000)
	insertSession("000000000002", 102, 100, true, &withinWindowB, 50_000)
	insertSession("000000000003", 103, 100, true, &agedOut, 90_000)  // aged out (>7 days before baseAsOf)
	insertSession("000000000004", 104, 100, false, nil, 15_000)       // unqualified

	// 2. Track 101 (Challenger) starts with 1 qualified stream (40_000ms) -> behind track 100
	insertSession("000000000005", 101, 101, true, &withinWindowB, 40_000)

	// 3. Ties: 102, 103, 104, 105 all have 1 stream; 103 has higher listened_ms (80k), 104 & 105 tie at 60k, 102 has 30k
	insertSession("000000000006", 101, 102, true, &withinWindowB, 30_000)
	insertSession("000000000007", 101, 103, true, &withinWindowB, 80_000)
	insertSession("000000000008", 101, 104, true, &withinWindowB, 60_000)
	insertSession("000000000009", 101, 105, true, &withinWindowB, 60_000)

	// 4. Unlinked track 106 (artist_id NULL) has 1 stream -> appears in Top Songs, excluded from Top Artists
	insertSession("000000000010", 101, 106, true, &withinWindowB, 45_000)

	// 5. Excluded catalog items with qualified sessions must NOT appear anywhere
	insertSession("000000000011", 101, 108, true, &withinWindowB, 90_000) // unpublished release
	insertSession("000000000012", 101, 109, true, &withinWindowB, 90_000) // future release
	insertSession("000000000013", 101, 110, true, &withinWindowB, 90_000) // moderated artist
	insertSession("000000000014", 101, 111, true, &withinWindowB, 90_000) // moderated + blank audio

	// 6. Track 107 has ONLY an unqualified play -> must NOT appear in charts
	insertSession("000000000015", 101, 107, false, nil, 10_000)

	chartsRepo := NewChartsRepository(pool)
	initial, err := chartsRepo.GetCharts(ctx, baseAsOf, 25)
	if err != nil {
		t.Fatalf("GetCharts initial: %v", err)
	}

	if !initial.AsOf.Equal(baseAsOf) ||
		!initial.WindowStart.Equal(baseAsOf.Add(-7*24*time.Hour)) ||
		!initial.WindowEnd.Equal(baseAsOf) ||
		initial.WindowDays != 7 ||
		initial.ScopeLabel != models.ChartsScopeLabel {
		t.Fatalf("unexpected window metadata: %+v", initial)
	}

	// Expected Top Songs order initially:
	// #1: 100 (2 streams, 100_000ms) [aged-out 90k & unqualified excluded]
	// #2: 103 (1 stream, 80_000ms)
	// #3: 104 (1 stream, 60_000ms) [stable ID tie vs 105]
	// #4: 105 (1 stream, 60_000ms)
	// #5: 106 (1 stream, 45_000ms) [unlinked track allowed in Top Songs]
	// #6: 101 (1 stream, 40_000ms)
	// #7: 102 (1 stream, 30_000ms)
	wantInitialSongs := []struct {
		id       int
		streams  int64
		listened int64
	}{
		{100, 2, 100_000},
		{103, 1, 80_000},
		{104, 1, 60_000},
		{105, 1, 60_000},
		{106, 1, 45_000},
		{101, 1, 40_000},
		{102, 1, 30_000},
	}
	if len(initial.TopSongs) != len(wantInitialSongs) {
		t.Fatalf("expected %d initial top songs, got %d (%+v)", len(wantInitialSongs), len(initial.TopSongs), initial.TopSongs)
	}
	for i, want := range wantInitialSongs {
		got := initial.TopSongs[i]
		if got.Rank != i+1 || got.Track.ID != want.id || got.StreamCount != want.streams || got.TotalListenedMS != want.listened {
			t.Fatalf("initial song rank %d mismatch: got (rank=%d id=%d streams=%d listened=%d), want (rank=%d id=%d streams=%d listened=%d)",
				i+1, got.Rank, got.Track.ID, got.StreamCount, got.TotalListenedMS, i+1, want.id, want.streams, want.listened)
		}
	}

	// Expected Top Artists initially (aggregated by artists.id, NOT name "Grace"!):
	// Artist 1 ('Grace'): tracks 100 (2, 100k) + 103 (1, 80k) = 3 streams, 180_000ms -> #1
	// Artist 2 ('Toby'):  tracks 101 (1, 40k)  + 104 (1, 60k) = 2 streams, 100_000ms -> #2
	// Artist 3 ('Grace'): tracks 102 (1, 30k)  + 105 (1, 60k) = 2 streams, 90_000ms  -> #3
	// Notice Artist 1 & Artist 3 are NOT merged even though both are named "Grace",
	// and Artist 4 (moderated) and Unlinked (106) do NOT appear.
	wantInitialArtists := []struct {
		id       int
		streams  int64
		listened int64
	}{
		{1, 3, 180_000},
		{2, 2, 100_000},
		{3, 2, 90_000},
	}
	if len(initial.TopArtists) != len(wantInitialArtists) {
		t.Fatalf("expected %d initial top artists, got %d (%+v)", len(wantInitialArtists), len(initial.TopArtists), initial.TopArtists)
	}
	for i, want := range wantInitialArtists {
		got := initial.TopArtists[i]
		if got.Rank != i+1 || got.Artist.ID != want.id || got.StreamCount != want.streams || got.TotalListenedMS != want.listened {
			t.Fatalf("initial artist rank %d mismatch: got %+v, want id=%d streams=%d listened=%d", i+1, got, want.id, want.streams, want.listened)
		}
	}

	// Now verify duplicate playback progress updates via PlaybackRepository do NOT inflate counts,
	// AND challenger 101 (Artist 2) overtakes leader 100 (Artist 1) to take #1 on BOTH lists!
	playbackRepo := NewPlaybackRepository(pool)
	challengerSessionID := "00000000-0000-4000-8000-000000000020"
	_, err = playbackRepo.CreateSession(ctx, challengerSessionID, 102, 101, 200_000, 0)
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	// Backdate started_at/last_activity_at 120s so server wall-clock clamping accepts 35_000ms -> 70_000ms cleanly.
	if _, err := pool.Exec(ctx, `
		UPDATE playback_sessions
		SET started_at = NOW() - INTERVAL '120 seconds',
			last_activity_at = NOW() - INTERVAL '120 seconds'
		WHERE id = $1::uuid
	`, challengerSessionID); err != nil {
		t.Fatal(err)
	}

	// Step progress in realistic <=13s increments (respecting server increment clamping)
	// past the 30s qualification threshold, then submit duplicate/additional updates.
	var s1 models.PlaybackSession
	for _, stepMS := range []int64{10_000, 20_000, 30_000, 35_000} {
		if _, err := pool.Exec(ctx, `UPDATE playback_sessions SET last_activity_at = NOW() - INTERVAL '15 seconds' WHERE id = $1::uuid`, challengerSessionID); err != nil {
			t.Fatal(err)
		}
		s1, err = playbackRepo.UpdateProgress(ctx, challengerSessionID, 102, stepMS, 200_000, stepMS)
		if err != nil {
			t.Fatalf("UpdateProgress(%d): %v", stepMS, err)
		}
	}
	if !s1.Qualified || s1.QualifiedAt == nil || s1.ListenedMS != 35_000 {
		t.Fatalf("expected session to qualify at 35000ms on threshold transition, got %+v", s1)
	}

	// Continue updating the already-qualified session (plus a duplicate 70_000ms update) to 70_000ms:
	// qualified_at must stay immutable and the session must still count once.
	var s2 models.PlaybackSession
	for _, stepMS := range []int64{45_000, 55_000, 65_000, 70_000, 70_000} {
		if _, err := pool.Exec(ctx, `UPDATE playback_sessions SET last_activity_at = NOW() - INTERVAL '15 seconds' WHERE id = $1::uuid`, challengerSessionID); err != nil {
			t.Fatal(err)
		}
		s2, err = playbackRepo.UpdateProgress(ctx, challengerSessionID, 102, stepMS, 200_000, stepMS)
		if err != nil {
			t.Fatalf("UpdateProgress(%d): %v", stepMS, err)
		}
	}
	if !s2.Qualified || s2.QualifiedAt == nil || !s2.QualifiedAt.Equal(*s1.QualifiedAt) || s2.ListenedMS != 70_000 {
		t.Fatalf("expected qualified_at to stay immutable across duplicate updates: %+v vs %+v (listened=%d)", s1.QualifiedAt, s2.QualifiedAt, s2.ListenedMS)
	}
	// Completing the already-qualified session (and repeating completion) must remain idempotent.
	if _, err := pool.Exec(ctx, `UPDATE playback_sessions SET last_activity_at = NOW() - INTERVAL '120 seconds' WHERE id = $1::uuid`, challengerSessionID); err != nil {
		t.Fatal(err)
	}
	s3, err := playbackRepo.CompleteSession(ctx, challengerSessionID, 102, 200_000, 200_000, 70_000)
	if err != nil {
		t.Fatalf("CompleteSession: %v", err)
	}
	s4, err := playbackRepo.CompleteSession(ctx, challengerSessionID, 102, 200_000, 200_000, 70_000)
	if err != nil {
		t.Fatalf("CompleteSession duplicate: %v", err)
	}
	if !s3.Qualified || !s4.Qualified || s3.QualifiedAt == nil || !s3.QualifiedAt.Equal(*s1.QualifiedAt) {
		t.Fatalf("expected completion to keep qualification immutable: %+v / %+v", s3, s4)
	}

	// Add one more qualified session for challenger 101 inside future window -> now track 101 has 3 streams total!
	insertSession("000000000021", 103, 101, true, &futureStream, 60_000)

	// Move asOf forward so earlier `withinWindowA` (baseAsOf - 6d) is STILL inside, wait — let's move asOf2 forward by 2 days
	// so withinWindowA (baseAsOf - 6d) is NOW 8 days old (> 7 days) and AGES OUT cleanly!
	asOf2 := baseAsOf.Add(48 * time.Hour)
	// Put challengerSessionID's qualified_at at futureStream so both new sessions are inside asOf2's window
	if _, err := pool.Exec(ctx, `UPDATE playback_sessions SET qualified_at = $2 WHERE id = $1::uuid`, challengerSessionID, futureStream); err != nil {
		t.Fatal(err)
	}

	afterOvertake, err := chartsRepo.GetCharts(ctx, asOf2, 25)
	if err != nil {
		t.Fatalf("GetCharts afterOvertake: %v", err)
	}

	// Track 101 now has: original withinWindowB (40k) + challengerSessionID updated once (70k) + session21 (60k) = 3 streams, 170_000ms!
	// Track 100 aged out its withinWindowA stream, leaving only withinWindowB = 1 stream, 50_000ms!
	// Wait: Track 103 still has 1 stream, 80_000ms, so Track 101 MUST be #1 with 3 streams & 170_000ms!
	if len(afterOvertake.TopSongs) == 0 {
		t.Fatal("expected non-empty TopSongs after overtake")
	}
	topSong := afterOvertake.TopSongs[0]
	if topSong.Rank != 1 || topSong.Track.ID != 101 || topSong.StreamCount != 3 || topSong.TotalListenedMS != 170_000 {
		t.Fatalf("expected track 101 to take #1 crown with 3 streams and 170000ms, got %+v", topSong)
	}
	// Verify track 100 aged out its older stream -> now 1 stream, 50_000ms
	var found100 *models.ChartSongEntry
	for i := range afterOvertake.TopSongs {
		if afterOvertake.TopSongs[i].Track.ID == 100 {
			found100 = &afterOvertake.TopSongs[i]
			break
		}
	}
	if found100 == nil || found100.StreamCount != 1 || found100.TotalListenedMS != 50_000 {
		t.Fatalf("expected track 100 older stream to age out cleanly leaving 1 stream / 50000ms, got %+v", found100)
	}

	// Artist 2 ('Toby') now has: Track 101 (3 streams, 170k) + Track 104 (1 stream, 60k) = 4 streams, 230_000ms -> takes #1 Artist crown!
	if len(afterOvertake.TopArtists) == 0 {
		t.Fatal("expected non-empty TopArtists after overtake")
	}
	topArtist := afterOvertake.TopArtists[0]
	if topArtist.Rank != 1 || topArtist.Artist.ID != 2 || topArtist.StreamCount != 4 || topArtist.TotalListenedMS != 230_000 {
		t.Fatalf("expected artist 2 to take #1 crown with 4 streams and 230000ms, got %+v", topArtist)
	}

	// Verify artist tie-breaking when stream_count AND total_listened_ms match:
	// Move asOf2 check after adding a 40_000ms stream for Artist 3 so Artist 1 (1 stream, 130k? wait: Artist 1 has track 100 (1, 50k) + track 103 (1, 80k) = 2 streams, 130_000ms;
	// Artist 3 has track 102 (1, 30k) + track 105 (1, 60k) = 2 streams, 90_000ms). Add 40_000ms to Artist 3? No, that would add a 3rd stream!
	// Instead, give Artist 1's track 100 an aged-out? No, set track 102 listened_ms=70_000 (30k+40k) so Artist 3 has 2 streams & 130_000ms — exact tie with Artist 1!
	if _, err := pool.Exec(ctx, `UPDATE playback_sessions SET listened_ms = 70000 WHERE id = '00000000-0000-4000-8000-000000000006'::uuid`); err != nil {
		t.Fatal(err)
	}
	tiedArtistsResult, err := chartsRepo.GetCharts(ctx, asOf2, 25)
	if err != nil {
		t.Fatalf("GetCharts tiedArtists: %v", err)
	}
	if len(tiedArtistsResult.TopArtists) < 3 {
		t.Fatalf("expected at least 3 top artists, got %d", len(tiedArtistsResult.TopArtists))
	}
	if tiedArtistsResult.TopArtists[1].Artist.ID != 1 || tiedArtistsResult.TopArtists[2].Artist.ID != 3 {
		t.Fatalf("expected artist tie (2 streams, 130000ms) to resolve by stable ID (1 before 3), got rank2=%+v rank3=%+v",
			tiedArtistsResult.TopArtists[1], tiedArtistsResult.TopArtists[2])
	}
}
