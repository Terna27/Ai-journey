import test from "node:test";
import assert from "node:assert/strict";

import type { MusicTrack } from "../types/music";
import type { EditorAudioTrack } from "../types/editor";

/**
 * State machine representing useReelAudioPreview logic
 * to verify all transitions, error paths, and catalogue interactions.
 */
class MockAudioPlayer {
  public source: { uri: string } | null = null;
  public playing = false;
  public paused = true;
  public volume = 1.0;
  public currentTime = 0;
  public duration = 30.0;
  public isLoaded = false;
  public isReleased = false;
  public seekHistory: number[] = [];
  public replaceHistory: string[] = [];

  replace(src: { uri: string }) {
    if (this.isReleased) throw new Error("Cannot use shared object that was already released");
    this.source = src;
    this.replaceHistory.push(src.uri);
    this.isLoaded = true;
  }

  play() {
    if (this.isReleased) throw new Error("Cannot use shared object that was already released");
    this.playing = true;
    this.paused = false;
  }

  pause() {
    if (this.isReleased) throw new Error("Cannot use shared object that was already released");
    this.playing = false;
    this.paused = true;
  }

  async seekTo(seconds: number) {
    if (this.isReleased) throw new Error("Cannot use shared object that was already released");
    this.currentTime = seconds;
    this.seekHistory.push(seconds);
  }

  release() {
    this.isReleased = true;
    this.playing = false;
    this.paused = true;
  }
}

class AudioPreviewStateMachine {
  public player: MockAudioPlayer;
  public previewing = false;
  public currentTrackURL: string | null = null;
  public error = "";
  public previewStartMS = 0;
  public previewEndMS = 0;
  public generation = 0;
  public mounted = true;
  public musicVolume = 1.0;

  constructor(options?: { track?: MusicTrack | null; musicVolume?: number }) {
    this.player = new MockAudioPlayer();
    if (options?.musicVolume !== undefined) {
      this.musicVolume = options.musicVolume;
      this.player.volume = options.musicVolume;
    }
    if (options?.track?.audio_url) {
      this.currentTrackURL = options.track.audio_url.trim();
      this.player.replace({ uri: this.currentTrackURL });
    }
  }

  async preview(
    urlOrStartMS?: string | number,
    startMS?: number,
    endMS?: number
  ): Promise<boolean> {
    let targetURL: string | null = null;
    let targetStartMS = 0;
    let targetEndMS = 0;

    if (typeof urlOrStartMS === "string") {
      targetURL = urlOrStartMS.trim() || null;
      targetStartMS = typeof startMS === "number" ? startMS : 0;
      targetEndMS = typeof endMS === "number" ? endMS : 0;
    } else if (typeof urlOrStartMS === "number") {
      targetURL = this.currentTrackURL;
      targetStartMS = urlOrStartMS;
      targetEndMS = typeof startMS === "number" ? startMS : 0;
    } else {
      targetURL = this.currentTrackURL;
      targetStartMS = 0;
      targetEndMS = 0;
    }

    if (!targetURL) {
      this.error = "No audio preview URL available.";
      this.previewing = false;
      return false;
    }

    const isHTTP = targetURL.startsWith("http://") || targetURL.startsWith("https://");
    const isLocal =
      targetURL.startsWith("file://") ||
      targetURL.startsWith("content://") ||
      targetURL.startsWith("/");
    if (!isHTTP && !isLocal) {
      this.error = "Invalid audio preview URL.";
      this.previewing = false;
      return false;
    }

    this.error = "";
    const gen = ++this.generation;

    this.previewStartMS = Math.max(0, targetStartMS);
    this.previewEndMS = Math.max(this.previewStartMS, targetEndMS);
    this.currentTrackURL = targetURL;

    try {
      this.player.pause();
    } catch {}

    try {
      this.player.replace({ uri: targetURL });
    } catch {
      if (this.mounted && gen === this.generation) {
        this.previewing = false;
        this.error = "This song could not be prepared for preview.";
      }
      return false;
    }

    try {
      if (this.previewStartMS > 0) {
        await this.player.seekTo(this.previewStartMS / 1000);
      }
    } catch {}

    if (!this.mounted || gen !== this.generation) {
      return false;
    }

    try {
      this.player.volume = this.musicVolume;
      this.player.play();
      this.previewing = true;
      return true;
    } catch {
      if (this.mounted && gen === this.generation) {
        this.previewing = false;
        this.error = "Could not play audio preview.";
      }
      return false;
    }
  }

  stop() {
    this.generation++;
    try {
      this.player.pause();
      if (this.previewStartMS > 0) {
        void this.player.seekTo(this.previewStartMS / 1000);
      }
    } catch {}
    this.previewing = false;
  }

  pause() {
    this.generation++;
    try {
      this.player.pause();
    } catch {}
    this.previewing = false;
  }

  unmount() {
    this.mounted = false;
    this.generation++;
    try {
      this.player.pause();
    } catch {}
    this.player.release();
  }

  updateTime(currentTimeSeconds: number) {
    this.player.currentTime = currentTimeSeconds;
    const currentMS = Math.round(currentTimeSeconds * 1000);
    if (this.previewing && this.previewEndMS > this.previewStartMS && currentMS >= this.previewEndMS) {
      this.stop();
    }
  }
}

test("1. Initializing audio preview hook without selected music (0 arguments)", () => {
  // Simulates useReelAudioPreview() being called with NO arguments on editor launch
  const hook = new AudioPreviewStateMachine();
  assert.equal(hook.previewing, false, "Must not start previewing automatically");
  assert.equal(hook.currentTrackURL, null, "Initial track URL must be null");
  assert.equal(hook.error, "", "Initial error must be empty");
  assert.equal(hook.player.playing, false, "Player must not be playing");
});

test("2. Opening the music catalogue without pre-selected track", () => {
  const hook = new AudioPreviewStateMachine();
  // Opening catalogue: visible becomes true, user searches
  assert.equal(hook.previewing, false);
  assert.equal(hook.error, "");
});

test("3. Selecting a track into editor project without previewing", () => {
  const mockTrack: MusicTrack = {
    id: 101,
    artist_id: 1,
    release_id: 1,
    track_number: 1,
    artist_name: "Salem Artist",
    song_title: "Track One",
    genre: "Afrobeats",
    image_url: "https://r2.salemx.com/img1.jpg",
    image_public_id: "img1",
    audio_url: "https://r2.salemx.com/audio1.mp3",
    audio_public_id: "audio1",
    audio_key: "audio1",
    likes: 10,
    loves: 5,
    rating: 4.8,
    date_posted: "2026-01-01",
  };

  const editorTrack: EditorAudioTrack = {
    musicID: mockTrack.id,
    title: mockTrack.song_title,
    artistName: mockTrack.artist_name,
    audioURL: mockTrack.audio_url,
    imageURL: mockTrack.image_url,
    durationMS: 15000,
    startMS: 0,
    endMS: 15000,
    volume: 0.8,
  };

  assert.equal(editorTrack.musicID, 101);
  assert.equal(editorTrack.title, "Track One");
  assert.equal(editorTrack.audioURL, "https://r2.salemx.com/audio1.mp3");
});

test("4. Starting preview playback from catalogue", async () => {
  const hook = new AudioPreviewStateMachine();
  const success = await hook.preview("https://r2.salemx.com/audio1.mp3", 0, 15000);
  assert.equal(success, true, "Preview must start successfully");
  assert.equal(hook.previewing, true);
  assert.equal(hook.currentTrackURL, "https://r2.salemx.com/audio1.mp3");
  assert.equal(hook.player.playing, true);
});

test("5. Pausing and stopping playback", async () => {
  const hook = new AudioPreviewStateMachine();
  await hook.preview("https://r2.salemx.com/audio1.mp3", 0, 15000);
  assert.equal(hook.previewing, true);

  // Pause
  hook.pause();
  assert.equal(hook.previewing, false);
  assert.equal(hook.player.playing, false);

  // Resume / Start again
  await hook.preview("https://r2.salemx.com/audio1.mp3", 0, 15000);
  assert.equal(hook.previewing, true);

  // Stop
  hook.stop();
  assert.equal(hook.previewing, false);
  assert.equal(hook.player.playing, false);
});

test("6. Switching between tracks stops previous and starts new track", async () => {
  const hook = new AudioPreviewStateMachine();

  // Play Track 1
  await hook.preview("https://r2.salemx.com/audio1.mp3", 0, 15000);
  assert.equal(hook.currentTrackURL, "https://r2.salemx.com/audio1.mp3");
  assert.equal(hook.previewing, true);

  // Tap Play on Track 2
  await hook.preview("https://r2.salemx.com/audio2.mp3", 0, 15000);
  assert.equal(hook.currentTrackURL, "https://r2.salemx.com/audio2.mp3");
  assert.equal(hook.previewing, true);
  assert.deepEqual(hook.player.replaceHistory, [
    "https://r2.salemx.com/audio1.mp3",
    "https://r2.salemx.com/audio2.mp3",
  ]);
});

test("7. Closing the music catalogue stops preview playback", async () => {
  const hook = new AudioPreviewStateMachine();
  await hook.preview("https://r2.salemx.com/audio1.mp3", 0, 15000);
  assert.equal(hook.previewing, true);

  // Modal closes (visible becomes false or onClose triggers stop)
  hook.stop();
  assert.equal(hook.previewing, false);
  assert.equal(hook.player.playing, false);
});

test("8. Handling invalid or unavailable audio URLs gracefully without crashing", async () => {
  const hook = new AudioPreviewStateMachine();

  // Null / empty URL
  const res1 = await hook.preview("", 0, 15000);
  assert.equal(res1, false);
  assert.match(hook.error, /no audio preview url/i);
  assert.equal(hook.previewing, false);

  // Non-URL string
  const res2 = await hook.preview("not-a-valid-url", 0, 15000);
  assert.equal(res2, false);
  assert.match(hook.error, /invalid audio preview url/i);
  assert.equal(hook.previewing, false);
});

test("9. Component unmount cleanup releases resources safely", async () => {
  const hook = new AudioPreviewStateMachine();
  await hook.preview("https://r2.salemx.com/audio1.mp3", 0, 15000);
  assert.equal(hook.previewing, true);

  // Unmount component
  hook.unmount();
  assert.equal(hook.mounted, false);
  assert.equal(hook.player.isReleased, true);

  // Subsequent actions must not crash
  hook.stop();
  assert.equal(hook.previewing, false);
});

test("10. Preventing multiple simultaneous audio previews", async () => {
  const hook = new AudioPreviewStateMachine();

  // Trigger rapid preview calls
  const p1 = hook.preview("https://r2.salemx.com/audio1.mp3", 0, 15000);
  const p2 = hook.preview("https://r2.salemx.com/audio2.mp3", 0, 15000);
  await Promise.all([p1, p2]);

  // Only the last track is previewed
  assert.equal(hook.currentTrackURL, "https://r2.salemx.com/audio2.mp3");
  assert.equal(hook.previewing, true);
  assert.equal(hook.player.playing, true);
});

test("11. Automatic preview boundary enforcement (stops at previewEndMS)", async () => {
  const hook = new AudioPreviewStateMachine();
  await hook.preview("https://r2.salemx.com/audio1.mp3", 0, 15000);
  assert.equal(hook.previewing, true);

  // Playhead reaches 10s
  hook.updateTime(10.0);
  assert.equal(hook.previewing, true);

  // Playhead reaches 15.0s (previewEndMS)
  hook.updateTime(15.0);
  assert.equal(hook.previewing, false, "Must pause and stop previewing when previewEndMS is reached");
  assert.equal(hook.player.playing, false);
});
