import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  cancelPodcastLive,
  endPodcastLive,
  getOwnedPodcastLive,
  getPodcastLiveHostToken,
  goLiveNowPodcastEpisode,
  schedulePodcastLiveEpisode,
  startPodcastLive,
} from "../api/podcastLive";
import { getMyPodcast, getMyPodcasts } from "../api/podcasts";
import { Screen } from "../components/layout/Screen";
import { LiveMicrophoneIndicator } from "../components/live/LiveMicrophoneIndicator";
import { VoiceClarityControl } from "../components/live/VoiceClarityControl";
import { PodcastArtwork } from "../components/podcast/PodcastArtwork";
import { ErrorState, LoadingState } from "../components/states";
import { useAuth } from "../context/AuthContext";
import { usePlayback } from "../context/PlaybackContext";
import { LiveAudioRoom } from "../live/liveAudioRoom";
import type { VoiceClarityState } from "../live/voiceClarity";
import {
  resetHostLiveMicState,
  updateHostLiveMicState,
} from "../live/micLevel";
import {
  cancelHostLiveReminder,
  reconcileHostLiveReminders,
  reminderInputFromLiveDetails,
  scheduleHostLiveReminder,
} from "../notifications/hostLiveReminders";
import { colors, radius, spacing } from "../theme";
import type { Podcast, PodcastEpisode } from "../types/podcast";
import type { PodcastLiveBroadcast } from "../types/podcastLive";

type Choice = {
  podcast: Podcast;
  episode: PodcastEpisode;
  liveDetails: PodcastLiveBroadcast | null;
};

function initialScheduleFields() {
  const value = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (part: number) => String(part).padStart(2, "0");
  return {
    date: `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`,
    time: `${pad(value.getHours())}:${pad(value.getMinutes())}`,
  };
}

export function StartLiveScreen() {
  const { clear } = usePlayback();
  const { user } = useAuth();
  const roomRef = useRef<LiveAudioRoom | null>(null);
  if (!roomRef.current) {
    roomRef.current = new LiveAudioRoom();
  }
  const activeSessionRef = useRef<string | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [selected, setSelected] = useState<Choice | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceClarityState, setVoiceClarityState] = useState<VoiceClarityState>(
    () => roomRef.current!.getVoiceClarityState(),
  );
  const [listeners, setListeners] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const defaults = useRef(initialScheduleFields());
  const [scheduleDate, setScheduleDate] = useState(defaults.current.date);
  const [scheduleTime, setScheduleTime] = useState(defaults.current.time);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const podcasts = await getMyPodcasts();
      const details = await Promise.all(
        podcasts.map((item) => getMyPodcast(item.id)),
      );
      const candidates = details.flatMap(({ podcast, episodes }) =>
        episodes
          .filter((episode) =>
            ["DRAFT", "SCHEDULED", "LIVE"].includes(episode.status),
          )
          .map((episode) => ({ podcast, episode })),
      );
      const available = await Promise.all(
        candidates.map(async ({ podcast, episode }) => {
          let liveDetails: PodcastLiveBroadcast | null = null;
          try {
            liveDetails = await getOwnedPodcastLive(episode.id);
          } catch {
            // A draft episode normally has no live session yet.
          }
          return { podcast, episode, liveDetails };
        }),
      );
      setChoices(available);
      setSelected((current) =>
        available.find((item) => item.episode.id === current?.episode.id) ??
        available[0] ??
        null,
      );

      void reconcileHostLiveReminders({
        accountId: user?.id,
        syncedPodcastIds: podcasts.map((item) => item.id),
        sessions: available.flatMap((item) =>
          item.liveDetails
            ? [reminderInputFromLiveDetails(item.liveDetails)]
            : [],
        ),
      });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your podcast episodes could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const disconnect = useCallback(async () => {
    const sessionId = activeSessionRef.current;
    activeSessionRef.current = null;
    if (roomRef.current) {
      await roomRef.current.disconnect();
    }
    setLive(false);
    setMuted(false);
    setMicLevel(0);
    setListeners(0);
    resetHostLiveMicState(sessionId);
  }, []);

  useEffect(() => () => {
    void disconnect();
  }, [disconnect]);

  const connectHostRoom = useCallback(
    async (sessionID: string) => {
      clear();
      activeSessionRef.current = sessionID;
      updateHostLiveMicState({
        sessionId: sessionID,
        status: "connecting",
        muted: false,
        level: 0,
      });

      const room = roomRef.current ?? new LiveAudioRoom();
      roomRef.current = room;

      const access = await getPodcastLiveHostToken(sessionID);
      await room.connect(access, {
        onParticipantsChanged: setListeners,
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
          setLive(false);
          setMicLevel(0);
          setListeners(0);
          resetHostLiveMicState(sessionID);
        },
      });
      await room.enableMicrophone();
      setMuted(false);
      setLive(true);
      setListeners(room.participantCount);
    },
    [clear],
  );

  const start = useCallback(async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      const details = await goLiveNowPodcastEpisode(selected.episode.id);
      await cancelHostLiveReminder({
        accountId: user?.id,
        sessionId: details.live_session.id,
        episodeId: selected.episode.id,
      });
      await connectHostRoom(details.live_session.id);
      setSelected((current) =>
        current ? { ...current, liveDetails: details } : current,
      );
    } catch (reason) {
      await disconnect();
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to start the live broadcast.",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, connectHostRoom, disconnect, selected, user?.id]);

  const schedule = useCallback(async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const scheduledAt = new Date(`${scheduleDate}T${scheduleTime}:00`);
      if (Number.isNaN(scheduledAt.getTime())) {
        throw new Error("Enter a valid date and time.");
      }
      if (scheduledAt.getTime() <= Date.now()) {
        throw new Error("The scheduled start must be in the future.");
      }
      const details = await schedulePodcastLiveEpisode(
        selected.episode.id,
        scheduledAt.toISOString(),
      );
      setSelected((current) =>
        current ? { ...current, liveDetails: details } : current,
      );
      setChoices((current) =>
        current.map((item) =>
          item.episode.id === selected.episode.id
            ? { ...item, liveDetails: details }
            : item,
        ),
      );
      const reminderResult = await scheduleHostLiveReminder({
        accountId: user?.id,
        details,
      });
      setMessage(
        reminderResult.status === "permission_denied"
          ? "Live broadcast scheduled. Notification permission was denied, so reminders are off."
          : "Live broadcast scheduled with a reminder notification.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to schedule live.",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, scheduleDate, scheduleTime, selected, user?.id]);

  const connectHost = useCallback(
    async (sessionID: string) => {
      setBusy(true);
      setError("");
      try {
        await connectHostRoom(sessionID);
      } catch (reason) {
        await disconnect();
        setError(
          reason instanceof Error
            ? reason.message
            : "Unable to connect the microphone.",
        );
      } finally {
        setBusy(false);
      }
    },
    [connectHostRoom, disconnect],
  );

  const startScheduled = useCallback(async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const details = await startPodcastLive(selected.episode.id);
      await cancelHostLiveReminder({
        accountId: user?.id,
        sessionId: details.live_session.id,
        episodeId: selected.episode.id,
      });
      setSelected((current) =>
        current ? { ...current, liveDetails: details } : current,
      );
      setBusy(false);
      await connectHost(details.live_session.id);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to start live.",
      );
      setBusy(false);
    }
  }, [busy, connectHost, selected, user?.id]);

  const cancelScheduled = useCallback(async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await cancelPodcastLive(selected.episode.id);
      await cancelHostLiveReminder({
        accountId: user?.id,
        sessionId: selected.liveDetails?.live_session.id,
        episodeId: selected.episode.id,
      });
      setMessage("Scheduled broadcast cancelled.");
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to cancel live.",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, load, selected, user?.id]);

  const toggleVoiceClarity = useCallback((enabled: boolean) => {
    const room = roomRef.current;
    if (!room) return;
    void room.setVoiceClarityEnabled(enabled).then(setVoiceClarityState);
  }, []);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !muted;
    await room.setMicrophoneEnabled(!next);
    setMuted(next);
    if (next) {
      setMicLevel(0);
    }
  }, [muted]);

  const end = useCallback(async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      await disconnect();
      await endPodcastLive(selected.episode.id);
      await cancelHostLiveReminder({
        accountId: user?.id,
        sessionId: selected.liveDetails?.live_session.id,
        episodeId: selected.episode.id,
      });
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to end the broadcast cleanly.",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, disconnect, load, selected, user?.id]);

  if (loading) return <LoadingState title="Loading your podcast episodes…" />;
  if (error && choices.length === 0)
    return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <Screen>
      <Text style={styles.eyebrow}>CREATOR LIVE</Text>
      <Text style={styles.title}>
        {live ? "You’re on air" : "Choose an episode"}
      </Text>
      <Text style={styles.subtitle}>
        {live
          ? `${listeners} listener${listeners === 1 ? "" : "s"} connected`
          : "Only draft episodes can start a new live broadcast."}
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}

      {live && selected ? (
        <View style={styles.livePanel}>
          <PodcastArtwork
            uri={selected.episode.artwork_url || selected.podcast.artwork_url}
            label={selected.episode.title}
            size={172}
            radiusValue={radius.xl}
          />
          <Text style={styles.liveTitle}>{selected.episode.title}</Text>
          <Text style={styles.podcast}>{selected.podcast.title}</Text>
          <View style={styles.micIndicatorWrap}>
            <LiveMicrophoneIndicator
              status="connected"
              muted={muted}
              level={micLevel}
            />
          </View>
          <View style={styles.voiceClarityWrap}>
            <VoiceClarityControl
              state={voiceClarityState}
              connected={live}
              disabled={busy}
              onToggle={toggleVoiceClarity}
            />
          </View>
          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void toggleMute()}
              style={({ pressed }) => [
                styles.muteButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.muteText}>
                {muted ? "Unmute microphone" : "Mute microphone"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void end()}
              style={({ pressed }) => [
                styles.endButton,
                pressed && styles.pressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.textPrimary} />
              ) : (
                <Text style={styles.endText}>End broadcast</Text>
              )}
            </Pressable>
          </View>
        </View>
      ) : choices.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No draft episodes available</Text>
          <Text style={styles.emptyText}>
            Create a podcast and draft episode on the web creator dashboard
            first.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {choices.map((choice) => {
            const active = selected?.episode.id === choice.episode.id;
            return (
              <Pressable
                key={choice.episode.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => setSelected(choice)}
                style={({ pressed }) => [
                  styles.choice,
                  active && styles.choiceActive,
                  pressed && styles.pressed,
                ]}
              >
                <PodcastArtwork
                  uri={choice.episode.artwork_url || choice.podcast.artwork_url}
                  label={choice.episode.title}
                  size={62}
                />
                <View style={styles.choiceCopy}>
                  <Text numberOfLines={2} style={styles.choiceTitle}>
                    {choice.episode.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.podcast}>
                    {choice.podcast.title}
                  </Text>
                </View>
                <View style={[styles.radio, active && styles.radioActive]} />
              </Pressable>
            );
          })}

          <VoiceClarityControl
            state={voiceClarityState}
            connected={live}
            disabled={busy}
            onToggle={toggleVoiceClarity}
          />

          {selected?.liveDetails?.live_session.status === "SCHEDULED" ? (
            <View style={styles.schedulePanel}>
              <Text style={styles.panelLabel}>SCHEDULED</Text>
              <Text style={styles.scheduledTime}>
                {new Date(
                  selected.liveDetails.live_session.scheduled_start_at,
                ).toLocaleString()}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void startScheduled()}
                style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}
              >
                {busy ? <ActivityIndicator color={colors.textPrimary} /> : <Text style={styles.startText}>Start live</Text>}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void cancelScheduled()}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Cancel broadcast</Text>
              </Pressable>
            </View>
          ) : selected?.liveDetails?.live_session.status === "LIVE" ? (
            <View style={styles.schedulePanel}>
              <Text style={styles.panelLabel}>LIVE NOW</Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void connectHost(selected.liveDetails!.live_session.id)}
                style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}
              >
                {busy ? <ActivityIndicator color={colors.textPrimary} /> : <Text style={styles.startText}>Connect microphone</Text>}
              </Pressable>
            </View>
          ) : (
            <View style={styles.schedulePanel}>
              <Text style={styles.panelTitle}>Start now or schedule</Text>
              <View style={styles.dateRow}>
                <TextInput
                  accessibilityLabel="Scheduled date"
                  onChangeText={setScheduleDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textMuted}
                  style={styles.dateInput}
                  value={scheduleDate}
                />
                <TextInput
                  accessibilityLabel="Scheduled time"
                  keyboardType="numbers-and-punctuation"
                  onChangeText={setScheduleTime}
                  placeholder="HH:MM"
                  placeholderTextColor={colors.textMuted}
                  style={styles.timeInput}
                  value={scheduleTime}
                />
              </View>
              <Text style={styles.localHint}>Uses your phone’s local date and time.</Text>
              <Pressable
                accessibilityRole="button"
                disabled={!selected || busy}
                onPress={() => void schedule()}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Schedule live broadcast</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!selected || busy}
                onPress={() => void start()}
                style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}
              >
                {busy ? <ActivityIndicator color={colors.textPrimary} /> : <Text style={styles.startText}>Go live now</Text>}
              </Pressable>
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: {
    color: colors.error,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: "900",
  },
  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 12,
  },
  error: { marginTop: spacing.lg, color: colors.error, fontSize: 11 },
  message: { marginTop: spacing.lg, color: colors.success, fontSize: 11 },
  list: { marginTop: spacing.xxl, gap: spacing.md },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  choiceActive: { borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4 },
  choiceCopy: { flex: 1, minWidth: 0 },
  choiceTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  podcast: { marginTop: 4, color: colors.textSecondary, fontSize: 11 },
  radio: {
    width: 18,
    height: 18,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.pill,
  },
  radioActive: { borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4 },
  startButton: {
    minHeight: 54,
    marginTop: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.error,
  },
  startText: { color: colors.textPrimary, fontSize: 14, fontWeight: "900" },
  schedulePanel: {
    marginTop: spacing.md,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  panelTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "900" },
  panelLabel: { color: colors.primaryOrange, fontSize: 10, fontWeight: "900", letterSpacing: 1.2 },
  scheduledTime: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  dateRow: { flexDirection: "row", gap: spacing.sm },
  dateInput: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    color: colors.textPrimary,
  },
  timeInput: {
    width: 94,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    color: colors.textPrimary,
  },
  localHint: { color: colors.textMuted, fontSize: 10 },
  secondaryButton: {
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.pill,
  },
  secondaryText: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  livePanel: { marginTop: spacing.xxxl, alignItems: "center" },
  liveTitle: {
    marginTop: spacing.lg,
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  micIndicatorWrap: {
    marginTop: spacing.lg,
  },
  voiceClarityWrap: {
    width: "100%",
    marginTop: spacing.lg,
  },
  controls: { width: "100%", marginTop: spacing.xxl, gap: spacing.md },
  muteButton: {
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.pill,
  },
  muteText: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  endButton: {
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.error,
  },
  endText: { color: colors.textPrimary, fontSize: 13, fontWeight: "900" },
  empty: { paddingVertical: 56, alignItems: "center" },
  emptyTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  emptyText: {
    maxWidth: 280,
    marginTop: spacing.sm,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
  },
  pressed: { opacity: 0.7 },
});
