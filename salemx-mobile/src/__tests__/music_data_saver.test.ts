import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import type { MusicTrack } from "../types/music.ts";
import {
  DEFAULT_MUSIC_QUALITY,
  MUSIC_QUALITY_STORAGE_KEY,
  normalizeMusicQuality,
  recordDataSaverFailure,
  selectMusicStream,
} from "../utils/musicQuality.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, "..");

function makeTrack(overrides: Partial<MusicTrack> = {}): MusicTrack {
  return {
    id: 55,
    artist_id: 1,
    release_id: null,
    track_number: 1,
    artist_name: "Lunen Iorshe",
    song_title: "Pressure",
    genre: "Afrobeat",
    image_url: "https://media.salemx.com.ng/SalemX%20Public/music/images/cover.jpg",
    image_public_id: "music/images/cover.jpg",
    audio_url: "https://media.salemx.com.ng/SalemX%20Public/music/audio/pressure.mp3",
    audio_public_id: "music/audio/pressure.mp3",
    data_saver_audio_url:
      "https://media.salemx.com.ng/SalemX%20Public/music/data-saver/pressure-64k.m4a",
    audio_key: "",
    likes: 0,
    loves: 0,
    rating: 0,
    date_posted: "2026-11-07T00:00:00Z",
    ...overrides,
  };
}

test("defaults Music quality to Standard and normalizes persisted values", () => {
  assert.equal(DEFAULT_MUSIC_QUALITY, "standard");
  assert.equal(MUSIC_QUALITY_STORAGE_KEY, "@salemx:music-quality");
  assert.equal(normalizeMusicQuality(undefined), "standard");
  assert.equal(normalizeMusicQuality(null), "standard");
  assert.equal(normalizeMusicQuality("high"), "standard");
  assert.equal(normalizeMusicQuality("data_saver"), "data_saver");
});

test("selects Standard or Data Saver stream cleanly and falls back when missing", () => {
  const withVariant = makeTrack();
  const withoutVariant = makeTrack({ id: 99, data_saver_audio_url: null });
  const emptyVariant = makeTrack({ id: 100, data_saver_audio_url: "   " });

  const standardChoice = selectMusicStream(withVariant, "standard");
  assert.equal(standardChoice.url, withVariant.audio_url);
  assert.equal(standardChoice.isDataSaver, false);
  assert.equal(standardChoice.effectiveQuality, "standard");

  const saverChoice = selectMusicStream(withVariant, "data_saver");
  assert.equal(saverChoice.url, withVariant.data_saver_audio_url);
  assert.equal(saverChoice.isDataSaver, true);
  assert.equal(saverChoice.effectiveQuality, "data_saver");

  const missingChoice = selectMusicStream(withoutVariant, "data_saver");
  assert.equal(missingChoice.url, withoutVariant.audio_url);
  assert.equal(missingChoice.isDataSaver, false);
  assert.equal(missingChoice.fellBackFromDataSaver, false);

  const blankChoice = selectMusicStream(emptyVariant, "data_saver");
  assert.equal(blankChoice.url, emptyVariant.audio_url);
  assert.equal(blankChoice.isDataSaver, false);
});

test("falls back to Standard once per track when Data Saver stream fails", () => {
  const track = makeTrack();
  const failedMap = new Map<number, string>();

  const firstAttempt = selectMusicStream(track, "data_saver", failedMap);
  assert.equal(firstAttempt.isDataSaver, true);
  assert.equal(firstAttempt.url, track.data_saver_audio_url);

  const fallback = recordDataSaverFailure(failedMap, track, firstAttempt);
  assert.ok(fallback);
  assert.equal(fallback.url, track.audio_url);
  assert.equal(fallback.isDataSaver, false);
  assert.equal(fallback.fellBackFromDataSaver, true);

  // Subsequent selections for the same track/variant stay on Standard without retrying Data Saver.
  const retrySelection = selectMusicStream(track, "data_saver", failedMap);
  assert.equal(retrySelection.url, track.audio_url);
  assert.equal(retrySelection.isDataSaver, false);
  assert.equal(retrySelection.fellBackFromDataSaver, true);

  // If Standard fails too, recordDataSaverFailure returns null so no infinite retry loop occurs.
  assert.equal(recordDataSaverFailure(failedMap, track, fallback), null);

  // Replacing the track with a new Data Saver URL allows trying the new variant.
  const updatedTrack = makeTrack({
    data_saver_audio_url:
      "https://media.salemx.com.ng/SalemX%20Public/music/data-saver/pressure-v2-64k.m4a",
  });
  const nextVariant = selectMusicStream(updatedTrack, "data_saver", failedMap);
  assert.equal(nextVariant.isDataSaver, true);
  assert.equal(nextVariant.url, updatedTrack.data_saver_audio_url);
});

test("PlaybackContext routes music play, queue, radio, restore, and crossfade through one stream selector", () => {
  const playbackSource = fs.readFileSync(
    path.join(srcRoot, "context/PlaybackContext.tsx"),
    "utf8",
  );

  // Single helper handles loading music tracks with fallback.
  assert.match(playbackSource, /const loadMusicTrack = useCallback\(/);
  assert.match(playbackSource, /selectMusicStream\(/);
  assert.match(playbackSource, /recordDataSaverFailure\(/);

  // Direct play, queue advance, Radio, retry, restore, and crossfade preload all use the selector.
  assert.match(playbackSource, /loadMusicTrack\(normalized\.track,/);
  assert.match(playbackSource, /loadMusicTrack\(track\);/);
  assert.match(playbackSource, /loadMusicTrack\(currentTrack, playerStatus\.currentTime\)/);
  assert.match(playbackSource, /const restoredSelection\s*=\s*selectMusicStream\(/);
  assert.match(playbackSource, /const nextSelection\s*=\s*selectMusicStream\(/);

  // Quality switch does not interrupt active track and Podcasts / Ads stay on direct audio URLs.
  assert.match(playbackSource, /Applies from the next track|applies from the next track/);
  assert.match(playbackSource, /loadAudio\(episode\.audio_url, startPositionSeconds\)/);
  assert.match(playbackSource, /player\.replace\(\{ uri: candidateAd\.media_url\.trim\(\) \}\)/);
});

test("Settings and Now Playing screens expose Music quality and explain fallback behavior", () => {
  const profileSource = fs.readFileSync(
    path.join(srcRoot, "screens/ProfileScreen.tsx"),
    "utf8",
  );
  const nowPlayingSource = fs.readFileSync(
    path.join(srcRoot, "screens/playback/NowPlayingScreen.tsx"),
    "utf8",
  );

  for (const source of [profileSource, nowPlayingSource]) {
    assert.match(source, /Standard/);
    assert.match(source, /Data Saver/);
    assert.match(source, /Applies from the next track so the current song keeps playing/);
    assert.match(source, /Songs\s+without a smaller version use Standard/);
  }
});
