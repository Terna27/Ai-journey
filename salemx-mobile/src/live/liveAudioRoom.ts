import { AudioSession } from "@livekit/react-native";

import { PermissionsAndroid, Platform } from "react-native";

import { Room, RoomEvent } from "livekit-client";

import type { LiveAccessToken } from "../types/podcast";

export type LiveAudienceMember = {
  id: string;
  name: string;
  anonymous: boolean;
};

type LiveAudioRoomCallbacks = {
  onParticipantsChanged?: (count: number) => void;

  onAudienceChanged?: (audience: LiveAudienceMember[]) => void;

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

  get participantCount() {
    return this.room?.remoteParticipants.size ?? 0;
  }

  get microphoneEnabled() {
    return this.room?.localParticipant.isMicrophoneEnabled ?? false;
  }

  async connect(
    access: LiveAccessToken,
    callbacks: LiveAudioRoomCallbacks = {},
  ) {
    await this.disconnect();

    await AudioSession.startAudioSession();

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });

    const updateAudience = () => {
      const audience = buildAudience(room);

      callbacks.onParticipantsChanged?.(audience.length);

      callbacks.onAudienceChanged?.(audience);
    };

    room.on(RoomEvent.ParticipantConnected, updateAudience);

    room.on(RoomEvent.ParticipantDisconnected, updateAudience);

    room.on(RoomEvent.ParticipantNameChanged, updateAudience);

    room.on(RoomEvent.Reconnected, updateAudience);

    room.on(RoomEvent.Disconnected, () => {
      callbacks.onAudienceChanged?.([]);
      callbacks.onParticipantsChanged?.(0);

      callbacks.onDisconnected?.();
    });

    try {
      await room.connect(access.connect_url, access.token);

      this.room = room;

      updateAudience();
    } catch (error) {
      room.removeAllListeners();

      await room.disconnect().catch(() => undefined);

      await Promise.resolve(AudioSession.stopAudioSession());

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
  }

  async setMicrophoneEnabled(enabled: boolean) {
    if (!this.room) {
      return;
    }

    await this.room.localParticipant.setMicrophoneEnabled(enabled);
  }

  async disconnect() {
    const room = this.room;

    this.room = null;

    if (room) {
      try {
        await room.localParticipant.setMicrophoneEnabled(false);
      } catch {
        // Already disconnected.
      }

      room.removeAllListeners();

      await room.disconnect().catch(() => undefined);
    }

    await Promise.resolve(AudioSession.stopAudioSession()).catch(
      () => undefined,
    );
  }
}
