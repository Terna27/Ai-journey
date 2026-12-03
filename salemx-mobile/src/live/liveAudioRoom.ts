import {
  startLiveAudioSession,
  stopLiveAudioSession,
} from "./liveKitManager";

import { PermissionsAndroid, Platform } from "react-native";

import {
  Room,
  RoomEvent,
  Track,
  type LocalTrackPublication,
} from "livekit-client";

import type { LiveAccessToken } from "../types/podcast";
import {
  extractLocalMicrophoneLevelFromStats,
  normalizeMicrophoneAudioLevel,
  smoothMicrophoneLevel,
  type AudioEnergySample,
} from "./micLevel";
import {
  defaultVoiceClarityAdapter,
  VoiceClarityController,
  type VoiceClarityRuntimeAdapter,
  type VoiceClarityState,
} from "./voiceClarity";

export type LiveAudienceMember = {
  id: string;
  name: string;
  anonymous: boolean;
};

export type LocalMicState = {
  connected: boolean;
  muted: boolean;
  level: number;
};

type LiveAudioRoomCallbacks = {
  onParticipantsChanged?: (count: number) => void;

  onAudienceChanged?: (audience: LiveAudienceMember[]) => void;

  onLocalMicStateChanged?: (state: LocalMicState) => void;

  onVoiceClarityChanged?: (state: VoiceClarityState) => void;

  onDisconnected?: () => void;
};

async function requestMicrophonePermission() {
  if (Platform.OS !== "android") {
    return;
  }

  const alreadyGranted = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
  );

  if (alreadyGranted) {
    return;
  }

  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    {
      title: "Microphone permission",
      message:
        "Salem-X needs your microphone so listeners can hear you during a live podcast.",
      buttonPositive: "Allow",
      buttonNegative: "Cancel",
    },
  );

  if (result !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error(
      "Microphone permission is required before you can go live.",
    );
  }
}

function buildAudience(room: Room): LiveAudienceMember[] {
  return Array.from(room.remoteParticipants.values()).map((participant) => {
    const identity = participant.identity;

    const anonymous =
      identity.startsWith("listener-") ||
      participant.name === "Anonymous listener";

    return {
      id: identity,
      anonymous,
      name: anonymous
        ? "Anonymous listener"
        : participant.name?.trim() || "Listener",
    };
  });
}

export class LiveAudioRoom {
  private room: Room | null = null;
  private micPollTimer: ReturnType<typeof setInterval> | null = null;
  private micCallback: ((state: LocalMicState) => void) | null = null;
  private voiceClarity: VoiceClarityController;
  private smoothedLevel = 0;
  private previousEnergySample: AudioEnergySample | null = null;
  private readingStats = false;

  constructor(
    voiceClarityAdapter: VoiceClarityRuntimeAdapter = defaultVoiceClarityAdapter(),
  ) {
    this.voiceClarity = new VoiceClarityController(voiceClarityAdapter);
  }

  getVoiceClarityState(): VoiceClarityState {
    return this.voiceClarity.getState();
  }

  async setVoiceClarityEnabled(enabled: boolean): Promise<VoiceClarityState> {
    const room = this.room;
    const track = room ? this.getPublishedMicrophone(room)?.track : undefined;
    return this.voiceClarity.setEnabled(
      enabled,
      room,
      track as any,
      () => this.room === room,
    );
  }

  private applyVoiceClarityIfRequested(room: Room): Promise<VoiceClarityState> {
    if (!this.voiceClarity.isRequested()) {
      return Promise.resolve(this.voiceClarity.getState());
    }
    const track = this.getPublishedMicrophone(room)?.track;
    if (!track) {
      return Promise.resolve(this.voiceClarity.getState());
    }
    return this.voiceClarity.applyToTrack(
      room,
      track as any,
      () => this.room === room,
    );
  }

  get participantCount() {
    return this.room?.remoteParticipants.size ?? 0;
  }

  get microphoneEnabled() {
    return this.room?.localParticipant.isMicrophoneEnabled ?? false;
  }

  private getPublishedMicrophone(room: Room): LocalTrackPublication | undefined {
    return room.localParticipant.getTrackPublication(Track.Source.Microphone);
  }

  private emitMicState(connected: boolean, muted: boolean, rawLevel: number) {
    if (!connected || muted) {
      this.smoothedLevel = 0;
      this.previousEnergySample = null;
      this.micCallback?.({ connected, muted, level: 0 });
      return;
    }

    const normalized = normalizeMicrophoneAudioLevel(rawLevel);
    this.smoothedLevel = smoothMicrophoneLevel(this.smoothedLevel, normalized);
    this.micCallback?.({
      connected: true,
      muted: false,
      level: this.smoothedLevel,
    });
  }

  private startMicMonitor(room: Room) {
    this.stopMicMonitor();

    const sampleMic = async () => {
      if (this.room !== room || this.readingStats) {
        return;
      }

      const publication = this.getPublishedMicrophone(room);
      const isEnabled =
        Boolean(publication?.track) &&
        !publication?.isMuted &&
        room.localParticipant.isMicrophoneEnabled;

      if (!isEnabled) {
        this.emitMicState(true, true, 0);
        return;
      }

      this.readingStats = true;
      try {
        let rawLevel: number | null = null;
        const sender = publication?.track?.sender;
        if (sender && typeof sender.getStats === "function") {
          const stats = await sender.getStats();
          const extracted = extractLocalMicrophoneLevelFromStats(
            stats,
            this.previousEnergySample,
          );
          this.previousEnergySample = extracted.energySample;
          rawLevel = extracted.level;
        }

        if (rawLevel === null) {
          rawLevel = room.localParticipant.audioLevel ?? 0;
        }

        if (this.room === room) {
          this.emitMicState(true, false, rawLevel);
        }
      } catch {
        if (this.room === room) {
          this.emitMicState(true, false, room.localParticipant.audioLevel ?? 0);
        }
      } finally {
        this.readingStats = false;
      }
    };

    this.micPollTimer = setInterval(() => {
      void sampleMic();
    }, 120);
  }

  private stopMicMonitor() {
    if (this.micPollTimer) {
      clearInterval(this.micPollTimer);
      this.micPollTimer = null;
    }
    this.smoothedLevel = 0;
    this.previousEnergySample = null;
    this.readingStats = false;
  }

  async connect(
    access: LiveAccessToken,
    callbacks: LiveAudioRoomCallbacks = {},
  ) {
    await this.disconnect();

    await startLiveAudioSession();

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });

    this.micCallback = callbacks.onLocalMicStateChanged ?? null;
    this.voiceClarity.setListener(callbacks.onVoiceClarityChanged ?? null);

    const updateAudience = () => {
      const audience = buildAudience(room);

      callbacks.onParticipantsChanged?.(audience.length);

      callbacks.onAudienceChanged?.(audience);
    };

    const syncMuteState = () => {
      const publication = this.getPublishedMicrophone(room);
      const muted =
        !publication?.track ||
        publication.isMuted ||
        !room.localParticipant.isMicrophoneEnabled;
      this.emitMicState(true, muted, room.localParticipant.audioLevel ?? 0);
    };

    room.on(RoomEvent.ParticipantConnected, updateAudience);

    room.on(RoomEvent.ParticipantDisconnected, updateAudience);

    room.on(RoomEvent.ParticipantNameChanged, updateAudience);

    room.on(RoomEvent.Reconnected, () => {
      updateAudience();
      if (this.room === room) {
        void this.applyVoiceClarityIfRequested(room);
      }
    });

    room.on(RoomEvent.ActiveSpeakersChanged, () => {
      syncMuteState();
    });

    room.on(RoomEvent.TrackMuted, (_pub, participant) => {
      if (participant === room.localParticipant) {
        syncMuteState();
      }
    });

    room.on(RoomEvent.TrackUnmuted, (_pub, participant) => {
      if (participant === room.localParticipant) {
        syncMuteState();
      }
    });

    room.on(RoomEvent.LocalTrackPublished, (pub) => {
      syncMuteState();
      if (
        this.room === room &&
        pub.source === Track.Source.Microphone
      ) {
        void this.applyVoiceClarityIfRequested(room);
      }
    });
    room.on(RoomEvent.LocalTrackUnpublished, syncMuteState);

    room.on(RoomEvent.Disconnected, () => {
      void this.voiceClarity.handleDisconnected();
      this.stopMicMonitor();
      this.emitMicState(false, false, 0);
      callbacks.onAudienceChanged?.([]);
      callbacks.onParticipantsChanged?.(0);

      callbacks.onDisconnected?.();
    });

    try {
      await room.connect(access.connect_url, access.token);

      this.room = room;
      this.startMicMonitor(room);

      updateAudience();
    } catch (error) {
      this.stopMicMonitor();
      this.micCallback = null;
      room.removeAllListeners();

      await room.disconnect().catch(() => undefined);

      await stopLiveAudioSession();

      throw error;
    }
  }

  async enableMicrophone() {
    if (!this.room) {
      throw new Error("Live room is not connected.");
    }

    await requestMicrophonePermission();

    const publication =
      await this.room.localParticipant.setMicrophoneEnabled(true);

    if (!publication && !this.room.localParticipant.isMicrophoneEnabled) {
      throw new Error("The microphone could not be published.");
    }

    this.emitMicState(true, false, this.room.localParticipant.audioLevel ?? 0);

    await this.applyVoiceClarityIfRequested(this.room);
  }

  async setMicrophoneEnabled(enabled: boolean) {
    if (!this.room) {
      return;
    }

    await this.room.localParticipant.setMicrophoneEnabled(enabled);
    this.emitMicState(
      true,
      !enabled,
      enabled ? (this.room.localParticipant.audioLevel ?? 0) : 0,
    );
  }

  async disconnect() {
    const room = this.room;
    const callback = this.micCallback;

    this.room = null;
    this.stopMicMonitor();
    this.micCallback = null;
    await this.voiceClarity.destroy();

    if (room) {
      try {
        await room.localParticipant.setMicrophoneEnabled(false);
      } catch {
        // Already disconnected.
      }

      room.removeAllListeners();

      await room.disconnect().catch(() => undefined);
    }

    callback?.({ connected: false, muted: false, level: 0 });

    await stopLiveAudioSession();
  }
}
