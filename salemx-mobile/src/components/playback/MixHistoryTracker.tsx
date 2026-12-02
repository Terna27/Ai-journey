import { useEffect } from "react";
import { useAuth } from "../../context/AuthContext";
import { usePlayback } from "../../context/PlaybackContext";
import { personalKey, writeCache } from "../../utils/homeMixes";

export function MixHistoryTracker() {
  const { user, status } = useAuth();
  const { currentTrack, source, isPlaying, playableKind, activeAd } = usePlayback();
  useEffect(() => {
    if (!user || status !== "authenticated" || !isPlaying || activeAd || playableKind !== "music" || !currentTrack || !source) return;
    const isMix = source.type === "playlist" || source.type === "mood" ||
      (source.type === "home" && (source.id === "afromix" || source.id === "partyjam"));
    if (isMix) void writeCache(personalKey(user.id, "last-mix"), { source, track: currentTrack });
  }, [user?.id, status, currentTrack, source, isPlaying, playableKind, activeAd]);
  return null;
}
