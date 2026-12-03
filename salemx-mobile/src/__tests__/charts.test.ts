import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import type { ChartArtistEntry, ChartSongEntry } from "../types/charts.ts";
import type { MusicTrack } from "../types/music.ts";
import {
  buildChartRankAccessibilityLabel,
  DEFAULT_CHARTS_SCOPE_LABEL,
  formatChartsAsOf,
  formatListeningDuration,
  formatStreamCount,
  GOLD_CROWN_COLOR,
  isNumberOneRank,
  normalizeChartsResult,
  rankChartArtists,
  rankChartSongs,
} from "../utils/charts.ts";

function makeTrack(id: number, title: string, artistName = "Grace"): MusicTrack {
  return {
    id,
    artist_id: 1,
    release_id: 10,
    track_number: 1,
    artist_name: artistName,
    song_title: title,
    genre: "Gospel",
    image_url: `https://cdn.example/${id}.jpg`,
    image_public_id: "",
    audio_url: `https://cdn.example/${id}.mp3`,
    audio_public_id: "",
    audio_key: "",
    likes: 0,
    loves: 0,
    rating: 0,
    date_posted: "2026-12-01T00:00:00Z",
  };
}

test("formats stream counts, durations, and as-of timestamps cleanly", () => {
  assert.equal(formatStreamCount(0), "0 streams");
  assert.equal(formatStreamCount(1), "1 stream");
  assert.equal(formatStreamCount(1250), "1,250 streams");

  assert.equal(formatListeningDuration(0), "0s");
  assert.equal(formatListeningDuration(45_000), "45s");
  assert.equal(formatListeningDuration(185_000), "3m");
  assert.equal(formatListeningDuration(5_400_000), "1h 30m");

  assert.equal(formatChartsAsOf(""), "");
  assert.equal(formatChartsAsOf("not-a-date"), "");
  assert.ok(formatChartsAsOf("2026-12-03T12:00:00Z").length > 0);
});

test("marks only rank #1 with accessible Number one label", () => {
  assert.equal(isNumberOneRank(1), true);
  assert.equal(isNumberOneRank(2), false);

  const label1 = buildChartRankAccessibilityLabel(1, "Crown Song", 12, 420_000);
  assert.ok(label1.startsWith("Number one,"));
  assert.ok(label1.includes("12 streams"));
  assert.ok(label1.includes("7m listened"));

  const label2 = buildChartRankAccessibilityLabel(2, "Runner Up", 8, 240_000);
  assert.ok(label2.startsWith("Rank 2,"));
  assert.equal(label2.includes("Number one"), false);
});

test("ranks songs and artists by streams, listening time, and stable ID, excluding zero-stream items", () => {
  const songs: ChartSongEntry[] = [
    { rank: 0, track: makeTrack(105, "Tie Higher ID"), stream_count: 2, total_listened_ms: 80_000 },
    { rank: 0, track: makeTrack(104, "Tie Lower ID"), stream_count: 2, total_listened_ms: 80_000 },
    { rank: 0, track: makeTrack(103, "Tie Higher Duration"), stream_count: 2, total_listened_ms: 120_000 },
    { rank: 0, track: makeTrack(100, "Leader"), stream_count: 3, total_listened_ms: 100_000 },
    { rank: 0, track: makeTrack(107, "No Qualifying Plays"), stream_count: 0, total_listened_ms: 0 },
  ];

  const rankedSongs = rankChartSongs(songs);
  assert.deepEqual(
    rankedSongs.map((entry) => [entry.rank, entry.track.id]),
    [
      [1, 100],
      [2, 103],
      [3, 104],
      [4, 105],
    ],
  );

  // Challenger (track 101) overtakes leader 100
  const overtakenSongs = rankChartSongs([
    ...songs,
    { rank: 0, track: makeTrack(101, "Challenger"), stream_count: 4, total_listened_ms: 140_000 },
  ]);
  assert.equal(overtakenSongs[0]?.rank, 1);
  assert.equal(overtakenSongs[0]?.track.id, 101);

  const artists: ChartArtistEntry[] = [
    { rank: 0, artist: { id: 3, name: "Grace" }, stream_count: 4, total_listened_ms: 200_000 },
    { rank: 0, artist: { id: 1, name: "Grace" }, stream_count: 4, total_listened_ms: 200_000 },
    { rank: 0, artist: { id: 2, name: "Toby" }, stream_count: 5, total_listened_ms: 210_000 },
    { rank: 0, artist: { id: 9, name: "Zero" }, stream_count: 0, total_listened_ms: 0 },
  ];

  const rankedArtists = rankChartArtists(artists);
  assert.deepEqual(
    rankedArtists.map((entry) => [entry.rank, entry.artist.id]),
    [
      [1, 2],
      [2, 1],
      [3, 3],
    ],
  );
});

test("normalizes chart metadata with consistent window and signed-in scope label", () => {
  const normalized = normalizeChartsResult({
    as_of: "2026-12-03T12:00:00Z",
    window_start: "2026-11-26T12:00:00Z",
    window_end: "2026-12-03T12:00:00Z",
    window_days: 7,
  });

  assert.equal(normalized.as_of, "2026-12-03T12:00:00Z");
  assert.equal(normalized.window_days, 7);
  assert.equal(normalized.scope_label, DEFAULT_CHARTS_SCOPE_LABEL);
  assert.deepEqual(normalized.top_songs, []);
  assert.deepEqual(normalized.top_artists, []);
});

test("wires Salem-X Charts into Music Home, navigation, and gold crown #1 UI", () => {
  const srcDir = path.resolve(import.meta.dirname, "..");
  const homeSource = fs.readFileSync(path.join(srcDir, "screens/HomeScreen.tsx"), "utf8");
  const homeSectionSource = fs.readFileSync(
    path.join(srcDir, "components/charts/SalemXChartsHomeSection.tsx"),
    "utf8",
  );
  const rowsSource = fs.readFileSync(
    path.join(srcDir, "components/charts/ChartsRows.tsx"),
    "utf8",
  );
  const chartsScreenSource = fs.readFileSync(
    path.join(srcDir, "screens/details/ChartsScreen.tsx"),
    "utf8",
  );
  const navigatorSource = fs.readFileSync(
    path.join(srcDir, "navigation/RootNavigator.tsx"),
    "utf8",
  );

  assert.ok(homeSource.includes("SalemXChartsHomeSection"));
  assert.ok(homeSource.includes('navigation.navigate("Charts")'));
  assert.ok(homeSource.includes('navigation.navigate("ArtistDetails"'));
  assert.ok(homeSectionSource.includes('title="Salem-X Charts"'));
  assert.ok(homeSectionSource.includes('actionLabel="See charts"'));
  assert.ok(rowsSource.includes('accessibilityLabel="Number one"'));
  assert.ok(rowsSource.includes('name="crown"'));
  assert.ok(rowsSource.includes("GOLD_CROWN_COLOR"));
  assert.equal(GOLD_CROWN_COLOR, "#F5B82E");
  assert.ok(chartsScreenSource.includes("playTrackQueue"));
  assert.ok(chartsScreenSource.includes('navigation.navigate("ArtistDetails"'));
  assert.ok(navigatorSource.includes('name="Charts"'));
});
