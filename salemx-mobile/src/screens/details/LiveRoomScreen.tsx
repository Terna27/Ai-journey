import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { RouteProp } from "@react-navigation/native";
import {
  startLiveAudioSession,
  stopLiveAudioSession,
} from "../../live/liveKitManager";
import { Room, RoomEvent } from "livekit-client";

import {
  getPodcastLive,
  getPodcastLiveListenerToken,
} from "../../api/podcastLive";
import { Screen } from "../../components/layout/Screen";
import { PodcastArtwork } from "../../components/podcast/PodcastArtwork";
import { ErrorState, LoadingState } from "../../components/states";
import { usePlayback } from "../../context/PlaybackContext";
import type { RootStackParamList } from "../../navigation/types";
import { colors, radius, spacing } from "../../theme";
import type { PodcastLiveBroadcast } from "../../types/podcastLive";

type Props = { route: RouteProp<RootStackParamList, "LiveRoom"> };
type ConnectionState =
  "idle" | "connecting" | "connected" | "reconnecting" | "disconnected";

export function LiveRoomScreen({ route }: Props) {
  const { clear } = usePlayback();
  const roomRef = useRef<Room | null>(null);
  const [broadcast, setBroadcast] = useState<PodcastLiveBroadcast | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [joinError, setJoinError] = useState("");
  const [state, setState] = useState<ConnectionState>("idle");

  const load = useCallback(async () => {
    try {
      setBroadcast(await getPodcastLive(route.params.sessionID));
      setError("");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load this broadcast.",
      );
    } finally {
      setLoading(false);
    }
  }, [route.params.sessionID]);

  useEffect(() => {
    void load();
  }, [load]);

  const leave = useCallback(() => {
    roomRef.current?.disconnect();
    roomRef.current = null;
    void stopLiveAudioSession();
    setState("disconnected");
  }, []);

  useEffect(() => () => leave(), [leave]);

  const join = useCallback(async () => {
    if (state === "connecting" || state === "connected") return;
    setState("connecting");
    setJoinError("");
    try {
      const access = await getPodcastLiveListenerToken(route.params.sessionID);
      clear();
      await startLiveAudioSession();
      const room = new Room({ adaptiveStream: true, dynacast: true });
      room.on(RoomEvent.Reconnecting, () => setState("reconnecting"));
      room.on(RoomEvent.Reconnected, () => setState("connected"));
      room.on(RoomEvent.Disconnected, () => setState("disconnected"));
      await room.connect(access.connect_url, access.token, {
        autoSubscribe: true,
      });
      roomRef.current = room;
      setState("connected");
      await load();
    } catch (reason) {
      roomRef.current?.disconnect();
      roomRef.current = null;
      void stopLiveAudioSession();
      setState("idle");
      setJoinError(
        reason instanceof Error ? reason.message : "Unable to join live audio.",
      );
    }
  }, [clear, load, route.params.sessionID, state]);

  if (loading) return <LoadingState title="Loading live room…" />;
  if (error || !broadcast)
    return (
      <ErrorState
        message={error || "Live broadcast not found."}
        onRetry={() => void load()}
      />
    );

  const { live_session: session, episode, podcast } = broadcast;
  const canJoin = session.status === "LIVE";
  const artwork = episode.artwork_url || podcast.artwork_url;

  return (
    <Screen>
      <View style={styles.hero}>
        <PodcastArtwork
          uri={artwork}
          label={episode.title}
          size={210}
          radiusValue={radius.xl}
        />
        <View
          style={[
            styles.badge,
            session.status !== "LIVE" && styles.inactiveBadge,
          ]}
        >
          <Text style={styles.badgeText}>{session.status}</Text>
        </View>
        <Text style={styles.title}>{episode.title}</Text>
        <Text style={styles.podcast}>{podcast.title}</Text>
        {episode.description ? (
          <Text style={styles.description}>{episode.description}</Text>
        ) : null}
      </View>

      {session.status === "SCHEDULED" ? (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Scheduled broadcast</Text>
          <Text style={styles.noticeText}>
            Starts {new Date(session.scheduled_start_at).toLocaleString()}
          </Text>
        </View>
      ) : null}
      {session.status === "ENDED" ? (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Broadcast ended</Text>
          <Text style={styles.noticeText}>
            A replay will appear on the podcast when the creator publishes the
            recording.
          </Text>
        </View>
      ) : null}
      {joinError ? <Text style={styles.error}>{joinError}</Text> : null}

      {canJoin ? (
        state === "connected" || state === "reconnecting" ? (
          <Pressable
            accessibilityRole="button"
            onPress={leave}
            style={({ pressed }) => [
              styles.leaveButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.leaveText}>
              {state === "reconnecting"
                ? "Reconnecting… Tap to leave"
                : "Listening live · Leave room"}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={state === "connecting"}
            onPress={() => void join()}
            style={({ pressed }) => [
              styles.joinButton,
              pressed && styles.pressed,
            ]}
          >
            {state === "connecting" ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <Text style={styles.joinText}>Join live audio</Text>
            )}
          </Pressable>
        )
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", paddingTop: spacing.lg },
  badge: {
    marginTop: spacing.lg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.error,
  },
  inactiveBadge: { backgroundColor: colors.amber },
  badgeText: {
    color: colors.textPrimary,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1,
  },
  title: {
    marginTop: spacing.md,
    color: colors.textPrimary,
    fontSize: 25,
    fontWeight: "900",
    textAlign: "center",
  },
  podcast: {
    marginTop: spacing.xs,
    color: colors.primaryOrange,
    fontSize: 13,
    fontWeight: "700",
  },
  description: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  notice: {
    marginTop: spacing.xxl,
    padding: spacing.lg,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  noticeTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  noticeText: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
  },
  error: {
    marginTop: spacing.lg,
    color: colors.error,
    fontSize: 11,
    textAlign: "center",
  },
  joinButton: {
    marginTop: spacing.xxl,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.error,
  },
  joinText: { color: colors.textPrimary, fontSize: 14, fontWeight: "900" },
  leaveButton: {
    marginTop: spacing.xxl,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.pill,
  },
  leaveText: { color: colors.error, fontSize: 13, fontWeight: "800" },
  pressed: { opacity: 0.7 },
});
