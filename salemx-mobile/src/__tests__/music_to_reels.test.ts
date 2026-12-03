import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { APIError } from "../api/errors.ts";
import type { MusicTrack } from "../types/music.ts";
import {
  buildCreateReelTrackParams,
  buildEditorAudioTrackFromMusicTrack,
  DEFAULT_REEL_AUDIO_CLIP_MS,
  fitPreloadedAudioTrackToVideoDuration,
  getReelMusicUploadErrorMessage,
  MAX_REEL_AUDIO_CLIP_MS,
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
    assert.match(missingID.reason, /catalog track ID/i);
  }

  const missingAudio = validateReelAudioTrack(makeTrack({ audio_url: "   " }));
  assert.equal(missingAudio.eligible, false);
  if (!missingAudio.eligible) {
    assert.equal(missingAudio.code, "NO_AUDIO");
    assert.match(missingAudio.reason, /playable audio/i);
  }

  const unlicensedOtherArtist = validateReelAudioTrack(
    makeTrack({ artist_id: 7, allow_reels_sync: false }),
    { viewerArtistID: 99 },
  );
  assert.equal(unlicensedOtherArtist.eligible, false);
  if (!unlicensedOtherArtist.eligible) {
    assert.equal(unlicensedOtherArtist.code, "UNLICENSED");
    assert.match(unlicensedOtherArtist.reason, /not licensed for Reel/i);
  }

  const ownUnlicensedTrack = validateReelAudioTrack(
    makeTrack({ artist_id: 7, allow_reels_sync: false }),
    { viewerArtistID: 7 },
  );
  assert.equal(ownUnlicensedTrack.eligible, true);
});

test("resolves preloaded Reel track from catalog ID and preserves authoritative metadata", async () => {
  const menuTrack = makeTrack({ id: 56, song_title: "Menu Song", artist_name: "Artist B" });
  const authoritative = makeTrack({
    id: 56,
    song_title: "Menu Song",
    artist_name: "Artist B",
    allow_reels_sync: true,
  });

  const resolved = await resolvePreloadedReelAudioTrack({
    initialTrack: menuTrack,
    initialTrackId: 56,
    fetchTrackByID: async (id) => {
      assert.equal(id, 56);
      return authoritative;
    },
    viewerArtistID: 99,
  });

  assert.equal(resolved.ok, true);
  if (resolved.ok) {
    assert.equal(resolved.audioTrack.musicID, 56);
    assert.equal(resolved.audioTrack.title, "Menu Song");
    assert.equal(resolved.audioTrack.artistName, "Artist B");
    assert.equal(resolved.audioTrack.startMS, 0);
    assert.equal(resolved.audioTrack.endMS, DEFAULT_REEL_AUDIO_CLIP_MS);
  }
});

test("rejects unavailable or unlicensed tracks on authoritative lookup without corrupting drafts", async () => {
  const notFoundResult = await resolvePreloadedReelAudioTrack({
    initialTrack: makeTrack({ id: 77 }),
    initialTrackId: 77,
    fetchTrackByID: async () => {
      throw new APIError({
        status: 404,
        code: "NOT_FOUND",
        message: "selected music is not available",
      });
    },
  });

  assert.equal(notFoundResult.ok, false);
  if (!notFoundResult.ok) {
    assert.match(notFoundResult.reason, /not available/i);
  }

  const unlicensedResult = await resolvePreloadedReelAudioTrack({
    initialTrack: makeTrack({ id: 88, artist_id: 4 }),
    initialTrackId: 88,
    fetchTrackByID: async () =>
      makeTrack({ id: 88, artist_id: 4, allow_reels_sync: false }),
    viewerArtistID: 12,
  });

  assert.equal(unlicensedResult.ok, false);
  if (!unlicensedResult.ok) {
    assert.match(unlicensedResult.reason, /not licensed/i);
  }
});

test("fits preloaded audio duration to added video clips and builds exact navigation params", () => {
  const track = makeTrack({ id: 59, song_title: "Different Song", artist_name: "Other Artist" });
  const params = buildCreateReelTrackParams(track);
  assert.equal(params.initialTrackId, 59);
  assert.equal(params.initialTrack.id, 59);

  const audioTrack = buildEditorAudioTrackFromMusicTrack(track);
  assert.equal(audioTrack.endMS, DEFAULT_REEL_AUDIO_CLIP_MS);

  const shortFit = fitPreloadedAudioTrackToVideoDuration(audioTrack, 8_500);
  assert.equal(shortFit.startMS, 0);
  assert.equal(shortFit.endMS, 8_500);

  const longFit = fitPreloadedAudioTrackToVideoDuration(audioTrack, 90_000);
  assert.equal(longFit.startMS, 0);
  assert.equal(longFit.endMS, MAX_REEL_AUDIO_CLIP_MS);
});

test("surfaces backend Reel sync upload eligibility errors clearly", () => {
  const unlicensedErr = new APIError({
    status: 403,
    code: "MUSIC_SYNC_UNLICENSED",
    message:
      "The selected music track is not licensed for video synchronization. You may only synchronize your own music or tracks with confirmed sync rights.",
  });
  assert.equal(
    getReelMusicUploadErrorMessage(unlicensedErr),
    unlicensedErr.message,
  );
  assert.equal(getReelMusicUploadErrorMessage(new Error("network timeout")), null);
});

test("wires Create Reel with this song into Now Playing, Music Home overflow menus, and Reel editor", () => {
  const srcDir = path.resolve(import.meta.dirname, "..");
  const nowPlaying = fs.readFileSync(
    path.join(srcDir, "screens/playback/NowPlayingScreen.tsx"),
    "utf8",
  );
  const trackActionsModal = fs.readFileSync(
    path.join(srcDir, "components/music/TrackActionsModal.tsx"),
    "utf8",
  );
  const homeScreen = fs.readFileSync(
    path.join(srcDir, "screens/HomeScreen.tsx"),
    "utf8",
  );
  const trackCard = fs.readFileSync(
    path.join(srcDir, "components/music/TrackCard.tsx"),
    "utf8",
  );
  const chartsRows = fs.readFileSync(
    path.join(srcDir, "components/charts/ChartsRows.tsx"),
    "utf8",
  );
  const createReel = fs.readFileSync(
    path.join(srcDir, "screens/CreateReelScreen.tsx"),
    "utf8",
  );
  const musicModal = fs.readFileSync(
    path.join(srcDir, "components/reels/editor/MusicCatalogueModal.tsx"),
    "utf8",
  );

  assert.ok(nowPlaying.includes("Create Reel with this song"));
  assert.ok(nowPlaying.includes("buildCreateReelTrackParams(currentTrack)"));
  assert.ok(nowPlaying.includes("playback.pause()"));

  assert.ok(trackActionsModal.includes("Create Reel with this song"));
  assert.ok(trackActionsModal.includes("buildCreateReelTrackParams(selected)"));
  assert.ok(trackActionsModal.includes("playback.pause()"));

  assert.ok(homeScreen.includes("TrackActionsModal"));
  assert.ok(homeScreen.includes("onMorePress={() => setMenuTrack(item.music)}"));
  assert.ok(homeScreen.includes("onSongMorePress={(entry) => setMenuTrack(entry.track)}"));
  assert.ok(trackCard.includes("onMorePress"));
  assert.ok(chartsRows.includes("onMorePress"));

  assert.ok(createReel.includes("resolvePreloadedReelAudioTrack"));
  assert.ok(createReel.includes("getMusicByID"));
  assert.ok(createReel.includes("playback.pause()"));
  assert.ok(createReel.includes("BeatSyncSheet"));
  assert.ok(createReel.includes("MusicEditSheet"));
  assert.ok(createReel.includes("MusicCatalogueModal"));
  assert.ok(createReel.includes("loadEditorDraft"));
  assert.ok(createReel.includes("Replace soundtrack?"));

  assert.ok(musicModal.includes("validateReelAudioTrack"));
  assert.ok(musicModal.includes("buildEditorAudioTrackFromMusicTrack"));
});
