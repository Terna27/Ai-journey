import { useCallback } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { useAuth } from "../context/AuthContext";
import { usePlayback } from "../context/PlaybackContext";
import type { RootStackParamList } from "../navigation/types";
import type { Podcast, PodcastEpisode } from "../types/podcast";

export function usePlayPodcastEpisode() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { status } = useAuth();
  const { playPodcastEpisode } = usePlayback();

  return useCallback(
    (
      podcast: Podcast,
      episode: PodcastEpisode,
      episodes: PodcastEpisode[],
      startPositionSeconds = 0,
    ) => {
      if (status !== "authenticated") {
        navigation.navigate("LoginGate", {
          message: "Sign in to listen to podcasts on Salem-X.",
        });
        return;
      }

      playPodcastEpisode(podcast, episode, episodes, startPositionSeconds);
    },
    [navigation, playPodcastEpisode, status],
  );
}
