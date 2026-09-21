import { AudioSession } from "@livekit/react-native";

import { PermissionsAndroid, Platform } from "react-native";
import { Room, RoomEvent } from "livekit-client";

import type { LiveAccessToken } from "../types/podcast";

type LiveAudioRoomCallbacks = {
  onParticipantsChanged?: (count: number) => void;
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

export class LiveAudioRoom {
  private room: Room | null = null;

  get participantCount() {
    return this.room?.numParticipants ?? 0;
  }

  get microphoneEnabled() {
    return this.room?.localParticipant.isMicrophoneEnabled ?? false;
  }

  async connect(
    access: LiveAccessToken,
    callbacks: LiveAudioRoomCallbacks = {},
  ) {
    await this.disconnect();

    await requestMicrophonePermission();

    await AudioSession.startAudioSession();

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });

    const updateParticipants = () => {
      callbacks.onParticipantsChanged?.(room.numParticipants);
    };

    room.on(RoomEvent.ParticipantConnected, updateParticipants);

    room.on(RoomEvent.ParticipantDisconnected, updateParticipants);

    room.on(RoomEvent.Reconnected, updateParticipants);

    room.on(RoomEvent.Disconnected, () => {
      callbacks.onDisconnected?.();
    });

    try {
      await room.connect(access.connect_url, access.token);

      this.room = room;
      updateParticipants();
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
        // The room may already be disconnected.
      }

      room.removeAllListeners();
      await room.disconnect().catch(() => undefined);
    }

    await Promise.resolve(AudioSession.stopAudioSession()).catch(
      () => undefined,
    );
  }
}
