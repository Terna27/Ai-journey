import { useCallback } from "react";

import { useNavigation } from "@react-navigation/native";

import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { useAuth } from "../context/AuthContext";

import { usePlayback } from "../context/PlaybackContext";

import type { RootStackParamList } from "../navigation/types";

import type { MusicTrack } from "../types/music";

import type { PlaybackSource } from "../types/playback";

import { buildPlaybackRequest } from "../utils/playbackRequest";

type PlayTrackQueueOptions = {
  track: MusicTrack;
  queue: MusicTrack[];
  source: PlaybackSource;
};

export function usePlayTrackQueue() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { status: authStatus } = useAuth();

  const { play } = usePlayback();

  return useCallback(
    ({ track, queue, source }: PlayTrackQueueOptions) => {
      if (authStatus !== "authenticated") {
        navigation.navigate("LoginGate", {
          message: "Sign in to play music on Salem-X.",
        });

        return;
      }

      if (!track.audio_url.trim()) {
        return;
      }

      play(
        buildPlaybackRequest({
          track,
          queue,
          source,
        }),
      );
    },
    [authStatus, navigation, play],
  );
}
