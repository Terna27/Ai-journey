import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { APIError } from "../api/errors.ts";
import type { MusicTrack } from "../types/music.ts";
import {
  buildCreateReelTrackParams,
  getReelMusicUploadErrorMessage,
  resolvePreloadedReelAudioTrack,
  validateReelAudioTrack,
} from "../utils/reelAudioSelection.ts";

function makeTrack(overrides: Partial<MusicTrack> = {}): MusicTrack {
  return {
    id: 42,
    artist_id: 7,
    release_id: 3,
    track_number: 1,
    artist_name: "Terna Peter",
    song_title: "Finally Over",
    genre: "Country",
    image_url: "https://cdn.example/cover.jpg",
    image_public_id: "cover",
    audio_url: "https://cdn.example/song.mp3",
    audio_public_id: "song",
    audio_key: "song.mp3",
    likes: 10,
    loves: 2,
    rating: 4.5,
    date_posted: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

test("validates Reel audio eligibility rules for catalog ID, audio URL, and sync rights", () => {
  assert.equal(validateReelAudioTrack(makeTrack({ allow_reels_sync: true })).eligible, true);
  assert.equal(validateReelAudioTrack(makeTrack()).eligible, true);

  const missingID = validateReelAudioTrack(makeTrack({ id: 0 }));
  assert.equal(missingID.eligible, false);
  if (!missingID.eligible) {
    assert.equal(missingID.code, "INVALID_TRACK");
  }

  const missingAudio = validateReelAudioTrack(makeTrack({ audio_url: "  " }));
  assert.equal(missingAudio.eligible, false);
  if (!missingAudio.eligible) {
    assert.equal(missingAudio.code, "NO_AUDIO");
  }

  const unlicensed = validateReelAudioTrack(
    makeTrack({ artist_id: 7, allow_reels_sync: false }),
    { viewerArtistID: 99 },
  );
  assert.equal(unlicensed.eligible, false);
  if (!unlicensed.eligible) {
    assert.equal(unlicensed.code, "UNLICENSED");
  }

  const ownTrack = validateReelAudioTrack(
    makeTrack({ artist_id: 7, allow_reels_sync: false }),
    { viewerArtistID: 7 },
  );
  assert.equal(ownTrack.eligible, true);
});

test("resolves preloaded track by catalog ID and rejects unavailable or unlicensed tracks", async () => {
  const track = makeTrack({ id: 56, song_title: "Menu Song", artist_name: "Artist B" });
  const params = buildCreateReelTrackParams(track);
  assert.equal(params.initialTrackId, 56);
  assert.equal(params.initialTrack.id, 56);

  const okResult = await resolvePreloadedReelAudioTrack({
    initialTrack: track,
    initialTrackId: 56,
    fetchTrackByID: async (id) => {
      assert.equal(id, 56);
      return makeTrack({ id: 56, song_title: "Menu Song", artist_name: "Artist B", allow_reels_sync: true });
    },
    viewerArtistID: 99,
  });
  assert.equal(okResult.ok, true);

  const missingResult = await resolvePreloadedReelAudioTrack({
    initialTrack: makeTrack({ id: 77 }),
    initialTrackId: 77,
    fetchTrackByID: async () => {
      throw new APIError({ status: 404, code: "NOT_FOUND", message: "selected music is not available" });
    },
  });
  assert.equal(missingResult.ok, false);

  const unlicensedErr = new APIError({
    status: 403,
    code: "MUSIC_SYNC_UNLICENSED",
    message: "The selected music track is not licensed for video synchronization.",
  });
  assert.equal(getReelMusicUploadErrorMessage(unlicensedErr), unlicensedErr.message);
});

test("wires Create Reel action into Now Playing, Music Home overflow menu, and CreateReelScreen", () => {
  const srcDir = path.resolve(import.meta.dirname, "..");
  const nowPlaying = fs.readFileSync(path.join(srcDir, "screens/playback/NowPlayingScreen.tsx"), "utf8");
  const trackActionsModal = fs.readFileSync(path.join(srcDir, "components/music/TrackActionsModal.tsx"), "utf8");
  const homeScreen = fs.readFileSync(path.join(srcDir, "screens/HomeScreen.tsx"), "utf8");
  const trackCard = fs.readFileSync(path.join(srcDir, "components/music/TrackCard.tsx"), "utf8");
  const createReel = fs.readFileSync(path.join(srcDir, "screens/CreateReelScreen.tsx"), "utf8");

  assert.ok(nowPlaying.includes("Create Reel with this song"));
  assert.ok(nowPlaying.includes("buildCreateReelTrackParams(currentTrack)"));
  assert.ok(nowPlaying.includes("playback.pause()"));

  assert.ok(trackActionsModal.includes("Create Reel with this song"));
  assert.ok(trackActionsModal.includes("buildCreateReelTrackParams(selected)"));
  assert.ok(trackActionsModal.includes("playback.pause()"));

  assert.ok(homeScreen.includes("TrackActionsModal"));
  assert.ok(homeScreen.includes("onMorePress={() => setMenuTrack(item.music)}"));
  assert.ok(trackCard.includes("onMorePress"));

  assert.ok(createReel.includes("resolvePreloadedReelAudioTrack"));
  assert.ok(createReel.includes("getMusicByID"));
  assert.ok(createReel.includes("playback.pause()"));
  assert.ok(createReel.includes("ReelEditorPreviewControls"));
  assert.ok(createReel.includes("ReelMusicTimeline"));
  assert.ok(createReel.includes("Replace soundtrack?"));
});
