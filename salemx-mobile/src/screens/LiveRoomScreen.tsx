import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { requestRecordingPermissionsAsync } from "expo-audio";

import {
  endPodcastLive,
  getPodcastHostToken,
  getPodcastListenerToken,
  getPublicPodcastLive,
  startPodcastLive,
} from "../api/podcasts";
import { APIError } from "../api/errors";
import { PlatformBrand } from "../components/layout/PlatformBrand";
import { useScreenTopSpacing } from "../components/layout/Screen";
import { LiveMicrophoneIndicator } from "../components/live/LiveMicrophoneIndicator";
import { VoiceClarityControl } from "../components/live/VoiceClarityControl";
import { useAuth } from "../context/AuthContext";
import { usePlayback } from "../context/PlaybackContext";
import { LiveAudioRoom, type LiveAudienceMember } from "../live/liveAudioRoom";
import type { VoiceClarityState } from "../live/voiceClarity";
import {
  resetHostLiveMicState,
  updateHostLiveMicState,
} from "../live/micLevel";
import { cancelHostLiveReminder } from "../notifications/hostLiveReminders";
import type { RootStackParamList } from "../navigation/types";
import { colors, radius, spacing } from "../theme";
import { resolveLiveJoinErrorMessage } from "../utils/reelsLiveIntegration";

type RouteProps = NativeStackScreenProps<
  RootStackParamList,
  "LiveRoom"
>["route"];

function messageFromError(error: unknown) {
  if (error instanceof APIError) {
    if (error.code === "NETWORK_ERROR") {
      return "Could not reach Salem-X. Check your connection and make sure the backend is running.";
    }

    if (error.code === "LIVE_START_TOO_EARLY") {
      return "This broadcast can start up to 10 minutes before its scheduled time.";
    }

    if (error.code === "LIVE_SESSION_NOT_JOINABLE") {
      return "This broadcast is not live yet.";
    }

    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong.";
}

export function LiveRoomScreen() {
  const topPadding = useScreenTopSpacing();
  const route = useRoute<RouteProps>();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { status: authStatus, user } = useAuth();
  const { pause } = usePlayback();

  const {
    mode,
    sessionID,
    episodeID,
    episodeTitle,
    podcastTitle,
    artworkURL,
    sessionStatus,
  } = route.params;

  const host = mode === "host";

  const roomRef = useRef<LiveAudioRoom | null>(null);
  const allowExitRef = useRef(false);

  if (!roomRef.current) {
    roomRef.current = new LiveAudioRoom();
  }

  const [status, setStatus] = useState<
    "idle" | "connecting" | "connected" | "ended"
  >("idle");
  const [backendStatus, setBackendStatus] = useState<"SCHEDULED" | "LIVE">(
    sessionStatus,
  );
  const [muted, setMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceClarityState, setVoiceClarityState] = useState<VoiceClarityState>(
    () => roomRef.current!.getVoiceClarityState(),
  );

  const [participants, setParticipants] = useState(0);

  const [audience, setAudience] = useState<LiveAudienceMember[]>([]);

  const [joinAsAnonymous, setJoinAsAnonymous] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const disconnectRoom = useCallback(async () => {
    const room = roomRef.current;

    if (room) {
      await room.disconnect();
    }

    setParticipants(0);
    setAudience([]);
    setMuted(false);
    setMicLevel(0);
    if (host) {
      resetHostLiveMicState(sessionID);
    }
  }, [host, sessionID]);

  useEffect(() => {
    return () => {
      void disconnectRoom();
    };
  }, [disconnectRoom]);

  useEffect(() => {
    if (!host) {
      return;
    }

    return navigation.addListener("beforeRemove", (event) => {
      if (allowExitRef.current || backendStatus !== "LIVE") {
        return;
      }

      event.preventDefault();

      Alert.alert(
        "End live broadcast?",
        "Leaving while the session is LIVE would disconnect your microphone. End the broadcast first so listeners are not left in a silent room.",
        [
          {
            text: "Stay live",
            style: "cancel",
          },
          {
            text: "End & leave",
            style: "destructive",
            onPress: () => {
              void (async () => {
                setError(null);

                try {
                  await endPodcastLive(episodeID);
                  setStatus("ended");
                  await disconnectRoom();
                  allowExitRef.current = true;
                  navigation.dispatch(event.data.action);
                } catch (error) {
                  setError(messageFromError(error));
                }
              })();
            },
          },
        ],
      );
    });
  }, [host, backendStatus, episodeID, navigation, disconnectRoom]);

  useEffect(() => {
    if (host || status !== "connected") {
      return;
    }

    const interval = setInterval(() => {
      void getPublicPodcastLive(sessionID)
        .then((broadcast) => {
          if (broadcast.live_session.status !== "LIVE") {
            setStatus("ended");
            void disconnectRoom();
          }
        })
        .catch(() => {
          // Keep the room alive through transient API
          // failures. The media connection is authoritative
          // until the next successful status refresh.
        });
    }, 5_000);

    return () => {
      clearInterval(interval);
    };
  }, [host, status, sessionID, disconnectRoom]);

  async function handleConnect() {
    if (status === "connecting") {
      return;
    }

    setStatus("connecting");
    setError(null);

    try {
      // Do not let music and a live room compete for the same
      // audio focus/session.
      pause();

      const room = roomRef.current;

      if (!room) {
        throw new Error("Live audio could not be initialized.");
      }

      if (host) {
        updateHostLiveMicState({
          sessionId: sessionID,
          status: "connecting",
          muted: false,
          level: 0,
        });

        const permission = await requestRecordingPermissionsAsync();

        if (!permission.granted) {
          throw new Error(
            "Microphone permission is required to host a live podcast.",
          );
        }

        const token = await getPodcastHostToken(sessionID);

        await room.connect(token, {
          onParticipantsChanged: setParticipants,
          onAudienceChanged: setAudience,
          onLocalMicStateChanged: (micState) => {
            setMicLevel(micState.level);
            setMuted(micState.muted);
            updateHostLiveMicState({
              sessionId: sessionID,
              status: micState.connected ? "connected" : "disconnected",
              muted: micState.muted,
              level: micState.level,
            });
          },
          onVoiceClarityChanged: setVoiceClarityState,
          onDisconnected: () => {
            setMicLevel(0);
            resetHostLiveMicState(sessionID);
            setStatus((previous) => (previous === "ended" ? previous : "idle"));
          },
        });

        try {
          await room.enableMicrophone();

          // Safe two-phase activation: the backend becomes
          // LIVE only after the provider connection and local
          // microphone publication both succeed.
          if (backendStatus === "SCHEDULED") {
            await startPodcastLive(episodeID);
            setBackendStatus("LIVE");
            void cancelHostLiveReminder({
              accountId: user?.id,
              sessionId: sessionID,
              episodeId: episodeID,
            });
          }
        } catch (error) {
          await room.disconnect();
          throw error;
        }
      } else {
        const token = await getPodcastListenerToken(
          sessionID,
          authStatus === "authenticated" && !joinAsAnonymous,
        );

        await room.connect(token, {
          onParticipantsChanged: setParticipants,
          onAudienceChanged: setAudience,
          onDisconnected: () => {
            setStatus((previous) => (previous === "ended" ? previous : "idle"));
          },
        });
      }

      setStatus("connected");
    } catch (error) {
      setStatus("idle");
      setMicLevel(0);
      if (host) {
        resetHostLiveMicState(sessionID);
      }
      const message = await resolveLiveJoinErrorMessage(
        error,
        sessionID,
        getPublicPodcastLive,
      );
      setError(message);
    }
  }

  function handleVoiceClarityToggle(enabled: boolean) {
    const room = roomRef.current;
    if (!room || !host) {
      return;
    }
    void room.setVoiceClarityEnabled(enabled).then(setVoiceClarityState);
  }

  async function handleMuteToggle() {
    const room = roomRef.current;

    if (!room || !host || status !== "connected") {
      return;
    }

    const nextMuted = !muted;
    setError(null);

    try {
      await room.setMicrophoneEnabled(!nextMuted);
      setMuted(nextMuted);
    } catch (error) {
      setError(messageFromError(error));
    }
  }

  async function handleEnd() {
    if (!host || backendStatus !== "LIVE") {
      return;
    }

    setError(null);

    try {
      // Keep the provider connection open until the backend
      // confirms the state transition. If this request fails,
      // the host remains connected and can retry instead of
      // leaving a falsely-live orphan session.
      await endPodcastLive(episodeID);
      allowExitRef.current = true;
      setStatus("ended");
      await disconnectRoom();
    } catch (error) {
      setError(messageFromError(error));
    }
  }

  async function handleLeave() {
    await disconnectRoom();
    navigation.goBack();
  }

  const listenerCount = host ? audience.length : participants;

  const connected = status === "connected";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: topPadding }]}
      showsVerticalScrollIndicator={false}
    >
      <PlatformBrand compact />

      <View style={styles.artworkWrap}>
        {artworkURL ? (
          <Image source={{ uri: artworkURL }} style={styles.artwork} />
        ) : (
          <View style={styles.artworkFallback}>
            <Text style={styles.artworkFallbackText}>◉</Text>
          </View>
        )}

        <View
          style={[
            styles.liveBadge,
            backendStatus === "LIVE"
              ? styles.liveBadgeOn
              : styles.liveBadgeWaiting,
          ]}
        >
          <View
            style={[
              styles.badgeDot,
              backendStatus === "LIVE"
                ? styles.badgeDotLive
                : styles.badgeDotWaiting,
            ]}
          />
          <Text
            style={[
              styles.liveBadgeText,
              backendStatus === "LIVE"
                ? styles.liveBadgeTextOn
                : styles.liveBadgeTextWaiting,
            ]}
          >
            {backendStatus === "LIVE" ? "LIVE" : "READY"}
          </Text>
        </View>
      </View>

      <Text style={styles.episodeTitle} numberOfLines={3}>
        {episodeTitle}
      </Text>

      <Text style={styles.podcastTitle} numberOfLines={2}>
        {podcastTitle}
      </Text>

      <View style={styles.roomStatusCard}>
        <View style={styles.roomStatusCopy}>
          <Text style={styles.roomStatusLabel}>
            {host ? "Host room" : "Listening room"}
          </Text>
          <Text style={styles.roomStatusValue}>
            {status === "connecting"
              ? "Connecting…"
              : status === "connected"
                ? host
                  ? muted
                    ? "Live · microphone muted"
                    : "Live · microphone on"
                  : "Connected · listening"
                : status === "ended"
                  ? "Broadcast ended"
                  : "Not connected"}
          </Text>
        </View>

        {host ? (
          <LiveMicrophoneIndicator
            status={
              status === "connected"
                ? "connected"
                : status === "connecting"
                  ? "connecting"
                  : "disconnected"
            }
            muted={muted}
            level={micLevel}
            compact
          />
        ) : null}

        <View style={styles.audienceBox}>
          <Text style={styles.audienceNumber}>{listenerCount}</Text>
          <Text style={styles.audienceLabel}>
            {listenerCount === 1 ? "listener" : "listeners"}
          </Text>
        </View>
      </View>

      {host ? (
        <View style={styles.hostMicPanel}>
          <LiveMicrophoneIndicator
            status={
              status === "connected"
                ? "connected"
                : status === "connecting"
                  ? "connecting"
                  : "disconnected"
            }
            muted={muted}
            level={micLevel}
          />
        </View>
      ) : null}

      {host && status !== "ended" ? (
        <View style={styles.voiceClarityPanel}>
          <VoiceClarityControl
            state={voiceClarityState}
            connected={connected}
            disabled={status === "connecting"}
            onToggle={handleVoiceClarityToggle}
          />
        </View>
      ) : null}

      {host && backendStatus === "LIVE" ? (
        <View style={styles.audiencePanel}>
          <View style={styles.audienceHeader}>
            <Text style={styles.audienceTitle}>Audience</Text>

            <Text style={styles.audienceTotal}>{listenerCount} listening</Text>
          </View>

          {audience.length === 0 ? (
            <Text style={styles.audienceEmpty}>Waiting for listeners…</Text>
          ) : (
            audience.map((listener) => (
              <View key={listener.id} style={styles.listenerRow}>
                <View style={styles.listenerAvatar}>
                  <Text style={styles.listenerAvatarText}>
                    {listener.anonymous
                      ? "?"
                      : listener.name.charAt(0).toUpperCase()}
                  </Text>
                </View>

                <View style={styles.listenerDetails}>
                  <Text style={styles.listenerName}>{listener.name}</Text>

                  <Text style={styles.listenerType}>
                    {listener.anonymous ? "Anonymous" : "Salem-X user"}
                  </Text>
                </View>

                <View style={styles.listenerOnlineDot} />
              </View>
            ))
          )}
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {status === "ended" ? (
        <View style={styles.endedCard}>
          <Text style={styles.endedTitle}>This live session has ended</Text>
          <Text style={styles.endedText}>
            You can return to Go Live to see other broadcasts or schedule
            another session.
          </Text>
        </View>
      ) : null}

      {!host &&
      authStatus === "authenticated" &&
      !connected &&
      status !== "ended" ? (
        <Pressable
          onPress={() => setJoinAsAnonymous((current) => !current)}
          style={styles.anonymousOption}
        >
          <View
            style={[
              styles.anonymousCheckbox,
              joinAsAnonymous && styles.anonymousCheckboxActive,
            ]}
          />

          <View style={{ flex: 1 }}>
            <Text style={styles.anonymousTitle}>Join anonymously</Text>

            <Text style={styles.anonymousDescription}>
              The host will see “Anonymous listener” instead of your Salem-X
              name.
            </Text>
          </View>
        </Pressable>
      ) : null}

      {!connected && status !== "ended" ? (
        <Pressable
          disabled={status === "connecting"}
          onPress={() => {
            void handleConnect();
          }}
          style={({ pressed }) => [
            styles.connectButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.connectButtonText}>
            {status === "connecting"
              ? "Connecting…"
              : host
                ? backendStatus === "LIVE"
                  ? "Reconnect microphone"
                  : "Start Live"
                : "Join & listen"}
          </Text>
        </Pressable>
      ) : null}

      {connected && host ? (
        <View style={styles.hostControls}>
          <Pressable
            onPress={() => {
              void handleMuteToggle();
            }}
            style={styles.controlButton}
          >
            <Text style={styles.controlSymbol}>{muted ? "◌" : "●"}</Text>
            <Text style={styles.controlLabel}>{muted ? "Unmute" : "Mute"}</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              void handleEnd();
            }}
            style={styles.endButton}
          >
            <Text style={styles.endButtonText}>End live</Text>
          </Pressable>
        </View>
      ) : null}

      {connected && !host ? (
        <View style={styles.listeningPulse}>
          <View style={styles.pulseBar} />
          <View style={[styles.pulseBar, styles.pulseBarTall]} />
          <View style={styles.pulseBar} />
          <View style={[styles.pulseBar, styles.pulseBarShort]} />
          <View style={[styles.pulseBar, styles.pulseBarTall]} />
        </View>
      ) : null}

      <Pressable
        onPress={() => {
          void handleLeave();
        }}
        style={styles.leaveButton}
      >
        <Text style={styles.leaveButtonText}>
          {status === "ended" ? "Back to Go Live" : "Leave room"}
        </Text>
      </Pressable>

      {host ? (
        <Text style={styles.safetyNote}>
          Salem-X only marks this session LIVE after the realtime room connects
          and your microphone publishes successfully.
        </Text>
      ) : (
        <Text style={styles.safetyNote}>
          Listener access is subscribe-only. Salem-X does not request your
          microphone to listen.
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxxl,
    alignItems: "stretch",
  },
  artworkWrap: {
    alignSelf: "center",
    marginTop: spacing.xl,
    position: "relative",
  },
  artwork: {
    width: 220,
    height: 220,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  artworkFallback: {
    width: 220,
    height: 220,
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  artworkFallbackText: {
    color: colors.primaryOrange,
    fontSize: 64,
  },
  liveBadge: {
    position: "absolute",
    right: 10,
    bottom: 10,
    height: 27,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 0,
  },
  liveBadgeOn: {
    backgroundColor: "rgba(240,68,56,0.88)",
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },
  liveBadgeWaiting: {
    backgroundColor: "rgba(11,11,13,0.86)",
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 10,
  },
  badgeDotLive: {
    backgroundColor: "#FFFFFF",
  },
  badgeDotWaiting: {
    backgroundColor: colors.amber,
  },
  liveBadgeText: {
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  liveBadgeTextOn: {
    color: "#FFFFFF",
  },
  liveBadgeTextWaiting: {
    color: colors.amber,
  },
  episodeTitle: {
    marginTop: spacing.xl,
    textAlign: "center",
    color: colors.textPrimary,
    fontSize: 21,
    lineHeight: 27,
    fontWeight: "900",
  },
  podcastTitle: {
    marginTop: 5,
    textAlign: "center",
    color: colors.textSecondary,
    fontSize: 11,
  },
  roomStatusCard: {
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surface,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  roomStatusLabel: {
    color: colors.textMuted,
    fontSize: 8,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  roomStatusCopy: {
    flex: 1,
    minWidth: 0,
    paddingRight: spacing.sm,
  },
  hostMicPanel: {
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: "center",
  },
  roomStatusValue: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 10,
    fontWeight: "700",
  },
  audienceBox: {
    minWidth: 56,
    alignItems: "center",
  },
  audienceNumber: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: "900",
  },
  audienceLabel: {
    marginTop: 1,
    color: colors.textMuted,
    fontSize: 8,
  },
  errorBox: {
    marginTop: spacing.md,
    padding: 10,
    borderRadius: radius.sm,
    backgroundColor: "rgba(240,68,56,0.10)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },
  errorText: {
    color: "#FF9D96",
    fontSize: 10,
    lineHeight: 15,
  },
  endedCard: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },
  endedTitle: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: "800",
  },
  endedText: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 9,
    lineHeight: 14,
  },
  connectButton: {
    minHeight: 46,
    marginTop: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.primaryOrange,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  connectButtonText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
  },
  hostControls: {
    marginTop: spacing.xl,
    flexDirection: "row",
    gap: spacing.sm,
  },
  controlButton: {
    flex: 1,
    minHeight: 54,
    borderRadius: radius.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  controlSymbol: {
    color: colors.textPrimary,
    fontSize: 17,
    lineHeight: 18,
  },
  controlLabel: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 8,
    fontWeight: "800",
  },
  endButton: {
    flex: 1,
    minHeight: 54,
    borderRadius: radius.md,
    backgroundColor: "rgba(240,68,56,0.14)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  endButtonText: {
    color: colors.error,
    fontSize: 10,
    fontWeight: "900",
  },
  listeningPulse: {
    height: 70,
    marginTop: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  pulseBar: {
    width: 5,
    height: 25,
    borderRadius: 10,
    backgroundColor: colors.primaryOrange,
  },
  pulseBarTall: {
    height: 42,
  },
  pulseBarShort: {
    height: 15,
  },
  leaveButton: {
    minHeight: 41,
    marginTop: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  leaveButtonText: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: "800",
  },
  safetyNote: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.sm,
    color: colors.textMuted,
    fontSize: 8,
    lineHeight: 13,
    textAlign: "center",
  },
  pressed: {
    opacity: 0.85,
  },
  audiencePanel: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },

  audienceHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },

  audienceTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },

  audienceTotal: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },

  audienceEmpty: {
    color: colors.textSecondary,
    fontSize: 12,
    paddingVertical: spacing.sm,
  },

  listenerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },

  listenerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceElevated,
  },

  listenerAvatarText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
  },

  listenerDetails: {
    flex: 1,
  },

  listenerName: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "700",
  },

  listenerType: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 10,
  },

  listenerOnlineDot: {
    width: 7,
    height: 7,
    borderRadius: 10,
    backgroundColor: "#29c46d",
  },

  anonymousOption: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },

  anonymousCheckbox: {
    width: 18,
    height: 18,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: 10,
  },

  anonymousCheckboxActive: {
    backgroundColor: colors.primaryOrange,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  anonymousTitle: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "700",
  },

  anonymousDescription: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 10,
    lineHeight: 15,
  },

  voiceClarityPanel: {
    marginTop: spacing.lg,
  },
});
