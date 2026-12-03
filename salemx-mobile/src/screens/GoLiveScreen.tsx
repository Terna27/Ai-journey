import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  cancelPodcastLive,
  createPodcast,
  createPodcastEpisode,
  deletePodcast,
  deletePodcastEpisode,
  getCurrentPodcastLive,
  getMyPodcast,
  getMyPodcasts,
  getOwnedPodcastLive,
  getUpcomingPodcastLive,
  preparePodcastLiveNow,
  schedulePodcastLive,
  updatePodcast,
  updatePodcastEpisode,
} from "../api/podcasts";
import { APIError } from "../api/errors";
import { uploadPodcastArtworkNative } from "../api/podcastArtworkNative";
import { SectionHeader } from "../components/discovery/SectionHeader";
import { KeyboardAwareInput } from "../components/forms/KeyboardAwareInput";
import { SchedulePicker } from "../components/forms/SchedulePicker";
import { PlatformBrand } from "../components/layout/PlatformBrand";
import { SCREEN_TOP_PADDING } from "../components/layout/screenSpacing";
import { LiveMicrophoneIndicator } from "../components/live/LiveMicrophoneIndicator";
import { PodcastArtwork } from "../components/podcast/PodcastArtwork";
import { RecordedPodcastUpload } from "../components/podcast/RecordedPodcastUpload";
import { useAuth } from "../context/AuthContext";
import { useHostLiveMicState } from "../live/micLevel";
import {
  cancelHostLiveReminder,
  reconcileHostLiveReminders,
  reminderInputFromLiveDetails,
  scheduleHostLiveReminder,
} from "../notifications/hostLiveReminders";
import type { RootStackParamList } from "../navigation/types";
import { colors, radius, shadows, spacing } from "../theme";
import type {
  Podcast,
  PodcastDetails,
  PodcastEpisode,
  PodcastLiveBroadcast,
  PodcastLiveDetails,
} from "../types/podcast";
import {
  formatBroadcastSchedule,
  formatLiveBroadcastAccessibilityLabel,
  formatUpcomingBroadcastAccessibilityLabel,
  resolveLiveHeaderSummary,
  toggleHostPanel,
  type HostManagementPanel,
} from "../utils/goLiveScreen";
import { preparePodcastArtworkUpload } from "../utils/podcastArtworkUpload";

const publicRefreshMS = 8_000;
const hostEarlyStartMS = 10 * 60 * 1000;

function messageFromError(error: unknown) {
  if (error instanceof APIError) {
    if (error.code === "NETWORK_ERROR") {
      return "Could not reach Salem-X. Check your connection and make sure the backend is running.";
    }

    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong.";
}

function initialScheduleParts() {
  const date = new Date(Date.now() + 30 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");

  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

function parseLocalSchedule(dateValue: string, timeValue: string) {
  const dateMatch = dateValue.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = timeValue.trim().match(/^(\d{2}):(\d{2})$/);

  if (!dateMatch || !timeMatch) {
    throw new Error("Use YYYY-MM-DD for the date and HH:MM for the time.");
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  const date = new Date(year, month - 1, day, hour, minute, 0, 0);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    throw new Error("Enter a valid schedule date and time.");
  }

  if (date.getTime() <= Date.now()) {
    throw new Error("The scheduled time must be in the future.");
  }

  return date;
}

async function pickArtwork() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    throw new Error("Photo access is required to choose podcast artwork.");
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9,
  });

  if (result.canceled) {
    return null;
  }

  return result.assets[0] ?? null;
}

function ActiveLiveBroadcastCard({
  item,
  isOwnBroadcast = false,
  onJoin,
}: {
  item: PodcastLiveBroadcast;
  isOwnBroadcast?: boolean;
  onJoin: () => void;
}) {
  const artworkURI = item.podcast.artwork_url || item.episode.artwork_url;
  const hostMic = useHostLiveMicState(
    isOwnBroadcast ? item.live_session.id : null,
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={formatLiveBroadcastAccessibilityLabel({
        episodeTitle: item.episode.title,
        podcastTitle: item.podcast.title,
      })}
      onPress={onJoin}
      style={({ pressed }) => [
        styles.liveCard,
        pressed && styles.cardPressed,
      ]}
    >
      <View style={styles.liveCardTopRow}>
        <PodcastArtwork
          uri={artworkURI}
          label={`${item.podcast.title} artwork`}
          size={68}
          radiusValue={radius.tile}
        />

        <View style={styles.liveCardCopy}>
          <View style={styles.liveBadgeRow}>
            <View style={styles.liveStatusPill}>
              <View style={styles.liveStatusDot} />
              <Text style={styles.liveStatusText}>Live</Text>
            </View>

            {isOwnBroadcast ? (
              <LiveMicrophoneIndicator
                compact
                status={hostMic.status}
                muted={hostMic.muted}
                level={hostMic.level}
              />
            ) : null}
          </View>

          <Text style={styles.liveCardTitle} numberOfLines={2}>
            {item.episode.title}
          </Text>

          <Text style={styles.liveCardHost} numberOfLines={1}>
            {item.podcast.title}
          </Text>
        </View>
      </View>

      <View style={styles.liveCardFooter}>
        <Text style={styles.liveCardListenerHint} numberOfLines={1}>
          {isOwnBroadcast ? "Your active broadcast" : "Open to listeners"}
        </Text>

        <View style={styles.joinLiveButton}>
          <Ionicons name="radio" size={14} color={colors.textPrimary} />
          <Text style={styles.joinLiveButtonText}>Join live</Text>
        </View>
      </View>
    </Pressable>
  );
}

function OwnerLiveSessionCard({
  details,
  busy,
  onOpenHostRoom,
  onCancelLive,
}: {
  details: PodcastLiveDetails;
  busy: boolean;
  onOpenHostRoom: (details: PodcastLiveDetails) => void;
  onCancelLive: (details: PodcastLiveDetails) => void;
}) {
  const live = details.live_session.status === "LIVE";
  const scheduledAt = new Date(
    details.live_session.scheduled_start_at,
  ).getTime();
  const canStart = live || scheduledAt - Date.now() <= hostEarlyStartMS;
  const hostMic = useHostLiveMicState(live ? details.live_session.id : null);

  return (
    <View style={styles.ownerLiveCard}>
      <View style={styles.ownerLiveCopy}>
        <View style={styles.ownerStatusRow}>
          {live ? (
            <View style={styles.liveStatusPill}>
              <View style={styles.liveStatusDot} />
              <Text style={styles.liveStatusText}>Live</Text>
            </View>
          ) : (
            <View style={styles.upcomingStatusPill}>
              <Text style={styles.upcomingStatusText}>Scheduled</Text>
            </View>
          )}

          {live ? (
            <LiveMicrophoneIndicator
              compact
              status={hostMic.status}
              muted={hostMic.muted}
              level={hostMic.level}
            />
          ) : null}
        </View>

        <Text style={styles.ownerLiveTitle} numberOfLines={1}>
          {details.episode.title}
        </Text>
        <Text style={styles.ownerLiveMeta}>
          {live
            ? "Broadcast is live"
            : formatBroadcastSchedule(details.live_session.scheduled_start_at)}
        </Text>
      </View>

      <View style={styles.ownerActions}>
        <Pressable
          accessibilityRole="button"
          disabled={!canStart}
          onPress={() => {
            onOpenHostRoom(details);
          }}
          style={[
            styles.inlinePrimary,
            !canStart && styles.disabledButton,
          ]}
        >
          <Text style={styles.inlinePrimaryText}>
            {live ? "Open" : canStart ? "Start" : "Not yet"}
          </Text>
        </Pressable>

        {!live ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              onCancelLive(details);
            }}
            style={styles.inlineSecondary}
          >
            <Text style={styles.inlineSecondaryText}>Cancel</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function UpcomingBroadcastCard({ item }: { item: PodcastLiveBroadcast }) {
  const artworkURI = item.podcast.artwork_url || item.episode.artwork_url;
  const scheduleLabel = formatBroadcastSchedule(
    item.live_session.scheduled_start_at,
  );

  return (
    <View
      accessible
      accessibilityLabel={formatUpcomingBroadcastAccessibilityLabel({
        episodeTitle: item.episode.title,
        podcastTitle: item.podcast.title,
        scheduledStartAt: item.live_session.scheduled_start_at,
      })}
      style={styles.upcomingCard}
    >
      <View style={styles.upcomingTopRow}>
        <PodcastArtwork
          uri={artworkURI}
          label={`${item.podcast.title} artwork`}
          size={56}
          radiusValue={radius.tile}
        />

        <View style={styles.upcomingCopy}>
          <Text style={styles.upcomingTitle} numberOfLines={2}>
            {item.episode.title}
          </Text>

          <Text style={styles.upcomingHost} numberOfLines={1}>
            {item.podcast.title}
          </Text>
        </View>
      </View>

      <View style={styles.upcomingMetaRow}>
        <View style={styles.schedulePill}>
          <Ionicons
            name="calendar-outline"
            size={13}
            color={colors.primaryOrange}
          />
          <Text style={styles.schedulePillText}>{scheduleLabel}</Text>
        </View>

        <View style={styles.upcomingStatusPill}>
          <Text style={styles.upcomingStatusText}>Upcoming</Text>
        </View>
      </View>
    </View>
  );
}

export function GoLiveScreen() {
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { status, user } = useAuth();
  const accountRef = useRef(user?.id);
  accountRef.current = user?.id;
  const createdDraftRef = useRef<number | null>(null);
  const creatingRef = useRef(false);

  const authenticated = status === "authenticated";

  const [current, setCurrent] = useState<PodcastLiveBroadcast[]>([]);
  const [upcoming, setUpcoming] = useState<PodcastLiveBroadcast[]>([]);
  const [myPodcasts, setMyPodcasts] = useState<Podcast[]>([]);
  const [selectedPodcastID, setSelectedPodcastID] = useState<number | null>(
    null,
  );
  const selectedIDRef = useRef(selectedPodcastID);
  selectedIDRef.current = selectedPodcastID;
  const [uploadEpoch, setUploadEpoch] = useState(0);
  const [selectedDetails, setSelectedDetails] = useState<PodcastDetails | null>(
    null,
  );
  const [ownedLives, setOwnedLives] = useState<PodcastLiveDetails[]>([]);

  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [activeHostPanel, setActiveHostPanel] =
    useState<HostManagementPanel | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] = useState("Talk");
  const [newArtwork, setNewArtwork] =
    useState<ImagePicker.ImagePickerAsset | null>(null);

  const [draftArtwork, setDraftArtwork] =
    useState<ImagePicker.ImagePickerAsset | null>(null);

  const [episodeTitle, setEpisodeTitle] = useState("");
  const [episodeDescription, setEpisodeDescription] = useState("");
  const [scheduleMode, setScheduleMode] = useState<"now" | "later">("later");
  const initialSchedule = useMemo(() => initialScheduleParts(), []);
  const [scheduleDate, setScheduleDate] = useState(initialSchedule.date);
  const [scheduleTime, setScheduleTime] = useState(initialSchedule.time);
  const [pickerMode, setPickerMode] = useState<"date" | "time" | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const focusedInput = useRef<TextInput | null>(null);
  const scrollOffset = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const upcomingYRef = useRef(0);
  const broadcastsYRef = useRef(0);

  useEffect(() => {
    createdDraftRef.current = null;
    creatingRef.current = false;
    setBusy(null);
    setMyPodcasts([]);
    setSelectedPodcastID(null);
    setSelectedDetails(null);
    setOwnedLives([]);
    setDraftArtwork(null);
    setShowCreateForm(false);
    setActiveHostPanel(null);
  }, [user?.id]);

  const revealInput = useCallback((input: TextInput) => {
    focusedInput.current = input;
    input.measureInWindow((_x, y, _w, h) => {
      const top = keyboardTop.current;
      if (top !== null && y + h + 16 > top) {
        scrollRef.current?.scrollTo({
          y: Math.max(0, scrollOffset.current + y + h + 16 - top),
          animated: true,
        });
      }
    });
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      keyboardTop.current = event.endCoordinates.screenY;
      if (focusedInput.current) {
        revealInput(focusedInput.current);
      }
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      keyboardTop.current = null;
    });

    return () => {
      show.remove();
      hide.remove();
    };
  }, [revealInput]);

  const pickerValue = new Date(`${scheduleDate}T${scheduleTime}:00`);
  const chooseSchedule = (date: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    if (pickerMode === "date") {
      setScheduleDate(
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
      );
    } else {
      setScheduleTime(`${pad(date.getHours())}:${pad(date.getMinutes())}`);
    }
    setPickerMode(null);
  };

  const scrollToY = useCallback((y: number) => {
    scrollRef.current?.scrollTo({
      y: Math.max(0, y - spacing.md),
      animated: true,
    });
  }, []);

  const refreshPublic = useCallback(async () => {
    const [liveItems, upcomingItems] = await Promise.all([
      getCurrentPodcastLive(),
      getUpcomingPodcastLive(),
    ]);

    setCurrent(liveItems);
    setUpcoming(upcomingItems);

    if (accountRef.current) {
      const ownUpcoming = upcomingItems.filter(
        (item) => item.podcast.owner_user_id === accountRef.current,
      );
      const ownLive = liveItems.filter(
        (item) => item.podcast.owner_user_id === accountRef.current,
      );
      const ownSessions = [...ownUpcoming, ...ownLive];
      if (ownSessions.length > 0) {
        void reconcileHostLiveReminders({
          accountId: accountRef.current,
          syncedPodcastIds: [],
          sessions: ownSessions.map(reminderInputFromLiveDetails),
        });
      }
    }
  }, []);

  const refreshMyPodcasts = useCallback(async () => {
    if (!authenticated) {
      setMyPodcasts([]);
      setSelectedDetails(null);
      setOwnedLives([]);
      return;
    }

    const owner = accountRef.current;
    const podcasts = await getMyPodcasts();
    if (accountRef.current !== owner) {
      return;
    }
    setMyPodcasts(podcasts);

    setSelectedPodcastID((currentID) => {
      if (currentID && podcasts.some((podcast) => podcast.id === currentID)) {
        return currentID;
      }

      return podcasts[0]?.id ?? null;
    });
  }, [authenticated, user?.id]);

  const refreshSelectedPodcast = useCallback(async () => {
    if (!authenticated || !selectedPodcastID) {
      setSelectedDetails(null);
      setOwnedLives([]);
      return;
    }

    const owner = accountRef.current;
    const details = await getMyPodcast(selectedPodcastID);
    if (
      accountRef.current !== owner ||
      selectedIDRef.current !== selectedPodcastID
    ) {
      return;
    }
    setSelectedDetails(details);

    const liveCandidates = details.episodes.filter(
      (episode) => episode.status === "SCHEDULED" || episode.status === "LIVE",
    );

    const resolved = await Promise.allSettled(
      liveCandidates.map((episode) => getOwnedPodcastLive(episode.id)),
    );

    if (
      accountRef.current !== owner ||
      selectedIDRef.current !== selectedPodcastID
    ) {
      return;
    }
    const nextOwnedLives = resolved.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );
    setOwnedLives(nextOwnedLives);

    void reconcileHostLiveReminders({
      accountId: owner,
      syncedPodcastIds: [selectedPodcastID],
      sessions: nextOwnedLives.map(reminderInputFromLiveDetails),
    });
  }, [authenticated, selectedPodcastID, user?.id]);

  const refreshAll = useCallback(async () => {
    setError(null);

    await Promise.all([refreshPublic(), refreshMyPodcasts()]);
  }, [refreshPublic, refreshMyPodcasts]);

  useFocusEffect(
    useCallback(() => {
      void refreshAll().catch((err) => {
        setError(messageFromError(err));
      });

      const interval = setInterval(() => {
        void refreshPublic().catch(() => {
          // Keep the last useful public state during a
          // transient refresh failure.
        });
      }, publicRefreshMS);

      return () => {
        clearInterval(interval);
      };
    }, [refreshAll, refreshPublic]),
  );

  useEffect(() => {
    void refreshSelectedPodcast().catch((err) => {
      setError(messageFromError(err));
    });
  }, [refreshSelectedPodcast]);

  function handleEpisodeAction(episode: PodcastEpisode, remove: boolean) {
    const owner = accountRef.current;
    const run = async () => {
      if (creatingRef.current || accountRef.current !== owner) {
        return;
      }
      creatingRef.current = true;
      setBusy(remove ? "delete-episode" : "publish-episode");
      setError(null);
      try {
        if (remove) {
          await deletePodcastEpisode(episode.id);
        } else {
          await updatePodcastEpisode(episode.id, { status: "PUBLISHED" });
        }
        if (accountRef.current !== owner) {
          return;
        }
        if (remove) {
          setUploadEpoch((value) => value + 1);
        }
        await refreshSelectedPodcast();
      } catch (err) {
        if (accountRef.current === owner) {
          setError(messageFromError(err));
        }
      } finally {
        if (accountRef.current === owner) {
          creatingRef.current = false;
          setBusy(null);
        }
      }
    };

    if (remove) {
      Alert.alert(
        "Delete episode?",
        `Delete “${episode.title}”? This cannot be undone.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: () => void run(),
          },
        ],
      );
    } else {
      void run();
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);

    try {
      await refreshAll();
      await refreshSelectedPodcast();
    } catch (err) {
      setError(messageFromError(err));
    } finally {
      setRefreshing(false);
    }
  }

  async function chooseNewArtwork() {
    setError(null);

    try {
      const asset = await pickArtwork();

      if (asset) {
        setNewArtwork(asset);
      }
    } catch (err) {
      setError(messageFromError(err));
    }
  }

  async function chooseDraftArtwork() {
    setError(null);

    try {
      const asset = await pickArtwork();

      if (asset) {
        setDraftArtwork(asset);
      }
    } catch (err) {
      setError(messageFromError(err));
    }
  }

  async function handleCreatePodcast() {
    if (creatingRef.current || busy !== null) {
      return;
    }
    if (!authenticated) {
      setError("Sign in before creating a podcast.");
      return;
    }
    if (!newTitle.trim()) {
      setError("Podcast title is required.");
      return;
    }
    if (!newArtwork) {
      setError("Choose podcast artwork before creating the show.");
      return;
    }
    const account = user?.id;
    creatingRef.current = true;
    setBusy("create-podcast");
    setError(null);
    setNotice(null);
    let stage = "Preparing artwork";
    let prepared: ReturnType<typeof preparePodcastArtworkUpload> | undefined;
    try {
      prepared = preparePodcastArtworkUpload(newArtwork);
      const input = {
        title: newTitle.trim(),
        description: newDescription.trim(),
        category: newCategory.trim() || "Talk",
        is_explicit: false,
      };
      stage = "Creating podcast draft";
      let id = createdDraftRef.current;
      if (id === null) {
        const created = await createPodcast(input);
        if (accountRef.current !== account) {
          return;
        }
        id = created.id;
        createdDraftRef.current = id;
        setSelectedPodcastID(id);
      } else {
        stage = "Updating saved draft";
        await updatePodcast(id, input);
        if (accountRef.current !== account) {
          return;
        }
      }
      stage = "Uploading podcast artwork";
      setNotice("Draft saved. Uploading artwork…");
      await uploadPodcastArtworkNative(id, prepared.uri, prepared.type);
      if (accountRef.current !== account) {
        return;
      }
      stage = "Publishing podcast";
      setNotice("Artwork uploaded. Publishing…");
      const published = await updatePodcast(id, { status: "PUBLISHED" });
      if (accountRef.current !== account) {
        return;
      }
      createdDraftRef.current = null;
      setNewTitle("");
      setNewDescription("");
      setNewCategory("Talk");
      setNewArtwork(null);
      setShowCreateForm(false);
      setSelectedPodcastID(published.id);
      setActiveHostPanel("live");
      setNotice(
        "Podcast created and published. You can schedule your first live episode now.",
      );
      stage = "Refreshing your podcast list";
      await refreshMyPodcasts();
    } catch (err) {
      if (accountRef.current !== account) {
        return;
      }
      const detail = messageFromError(err);
      const saved = createdDraftRef.current;
      setError(
        `${stage} failed: ${detail}${saved !== null ? ` Your draft (#${saved}) is saved. Tap Create & publish again to continue that draft.` : ""}`,
      );
      setNotice(
        saved !== null
          ? "Your podcast draft is saved; the remaining step can be retried."
          : null,
      );
      if (saved !== null) {
        void refreshMyPodcasts().catch(() => {});
      }
    } finally {
      prepared?.cleanup();
      if (accountRef.current === account) {
        creatingRef.current = false;
        setBusy(null);
      }
    }
  }

  async function handlePublishSelectedPodcast() {
    const podcast = selectedDetails?.podcast;

    if (!podcast) {
      return;
    }

    if (!podcast.artwork_url && !draftArtwork) {
      setError("Choose artwork before publishing this podcast.");
      return;
    }

    setBusy("publish-podcast");
    setError(null);
    setNotice(null);

    try {
      if (draftArtwork) {
        const prepared = preparePodcastArtworkUpload(draftArtwork);
        try {
          await uploadPodcastArtworkNative(
            podcast.id,
            prepared.uri,
            prepared.type,
          );
        } finally {
          prepared.cleanup();
        }
      }

      await updatePodcast(podcast.id, { status: "PUBLISHED" });

      setDraftArtwork(null);
      setNotice("Podcast published. Live scheduling is now available.");

      await refreshMyPodcasts();
      await refreshSelectedPodcast();
    } catch (err) {
      setError(messageFromError(err));
    } finally {
      setBusy(null);
    }
  }

  async function createLiveEpisode() {
    const podcast = selectedDetails?.podcast;

    if (!podcast) {
      throw new Error("Select a podcast first.");
    }

    if (podcast.status !== "PUBLISHED") {
      throw new Error("Publish this podcast before scheduling a live episode.");
    }

    if (!episodeTitle.trim()) {
      throw new Error("Live episode title is required.");
    }

    return createPodcastEpisode(podcast.id, {
      title: episodeTitle.trim(),
      description: episodeDescription.trim(),
      season_number: 1,
      episode_number: null,
      episode_type: "FULL",
      duration_ms: 0,
      status: "DRAFT",
      is_explicit: false,
    });
  }

  async function handleCreateLive() {
    setBusy("create-live");
    setError(null);
    setNotice(null);

    let createdEpisodeID: number | null = null;
    let liveSessionCreated = false;

    try {
      // Validate the local schedule before creating a draft
      // episode so malformed date/time input cannot leave
      // orphaned drafts behind.
      const scheduledDate =
        scheduleMode === "later"
          ? parseLocalSchedule(scheduleDate, scheduleTime)
          : null;

      const episode = await createLiveEpisode();
      createdEpisodeID = episode.id;

      if (scheduleMode === "now") {
        const details = await preparePodcastLiveNow(episode.id);
        liveSessionCreated = true;

        setEpisodeTitle("");
        setEpisodeDescription("");

        navigation.navigate("LiveRoom", {
          mode: "host",
          sessionID: details.live_session.id,
          episodeID: details.episode.id,
          episodeTitle: details.episode.title,
          podcastTitle: details.podcast.title,
          artworkURL: details.podcast.artwork_url,
          sessionStatus:
            details.live_session.status === "LIVE" ? "LIVE" : "SCHEDULED",
        });
      } else if (scheduledDate) {
        const scheduledDetails = await schedulePodcastLive(
          episode.id,
          scheduledDate.toISOString(),
        );
        liveSessionCreated = true;

        const reminderResult = await scheduleHostLiveReminder({
          accountId: user?.id,
          details: scheduledDetails,
        });

        setEpisodeTitle("");
        setEpisodeDescription("");
        const next = initialScheduleParts();
        setScheduleDate(next.date);
        setScheduleTime(next.time);
        setNotice(
          reminderResult.status === "permission_denied"
            ? "Live episode scheduled. Notification permission was denied, so reminders are off. You can still start the broadcast from Go Live."
            : "Live episode scheduled with a reminder notification. It will stay upcoming until you connect your microphone and start the broadcast.",
        );

        await Promise.all([refreshSelectedPodcast(), refreshPublic()]);
      }
    } catch (err) {
      // If episode creation succeeded but live-session creation
      // failed, remove the unused draft. Never delete after a
      // live session exists: that state must remain recoverable.
      if (createdEpisodeID && !liveSessionCreated) {
        await deletePodcastEpisode(createdEpisodeID).catch(() => undefined);
      }

      setError(messageFromError(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCancelLive(details: PodcastLiveDetails) {
    setBusy(`cancel-${details.live_session.id}`);
    setError(null);

    try {
      await cancelPodcastLive(details.episode.id);
      await cancelHostLiveReminder({
        accountId: user?.id,
        sessionId: details.live_session.id,
        episodeId: details.episode.id,
      });

      setNotice("Scheduled broadcast cancelled.");

      await Promise.all([refreshSelectedPodcast(), refreshPublic()]);
    } catch (err) {
      setError(messageFromError(err));
    } finally {
      setBusy(null);
    }
  }

  function openHostRoom(details: PodcastLiveDetails) {
    navigation.navigate("LiveRoom", {
      mode: "host",
      sessionID: details.live_session.id,
      episodeID: details.episode.id,
      episodeTitle: details.episode.title,
      podcastTitle: details.podcast.title,
      artworkURL: details.podcast.artwork_url,
      sessionStatus:
        details.live_session.status === "LIVE" ? "LIVE" : "SCHEDULED",
    });
  }

  function openListenerRoom(item: PodcastLiveBroadcast) {
    navigation.navigate("LiveRoom", {
      mode: "listener",
      sessionID: item.live_session.id,
      episodeID: item.episode.id,
      episodeTitle: item.episode.title,
      podcastTitle: item.podcast.title,
      artworkURL: item.podcast.artwork_url,
      sessionStatus: "LIVE",
    });
  }

  function openSignInToHost() {
    navigation.navigate("LoginGate", {
      message:
        "Create a free account or log in to schedule and host live podcasts.",
    });
  }

  const selectedPodcast = selectedDetails?.podcast ?? null;
  const manageableEpisodes =
    selectedDetails?.episodes.filter(
      (episode) => Boolean(episode.audio_url) || episode.status === "DRAFT",
    ) ?? [];

  const headerSummary = resolveLiveHeaderSummary({
    liveCount: current.length,
    upcomingCount: upcoming.length,
  });

  return (
    <View style={styles.screenShell}>
      <View
        pointerEvents="none"
        style={[
          styles.statusBarSpacer,
          { height: insets.top, backgroundColor: colors.darkCharcoal },
        ]}
      />

      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <SchedulePicker
          mode={pickerMode}
          value={pickerValue}
          onChoose={chooseSchedule}
          onClose={() => setPickerMode(null)}
        />

        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={(event) => {
            scrollOffset.current = event.nativeEvent.contentOffset.y;
          }}
          style={styles.screen}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void handleRefresh();
              }}
              tintColor={colors.primaryOrange}
              colors={[colors.primaryOrange]}
              progressBackgroundColor={colors.cardGraphiteElevated}
            />
          }
        >
          {/* TOP BAR (aligned with Music Home) */}
          <View style={styles.topBar}>
            <View style={styles.topBarSide}>
              <PlatformBrand showName={false} />
            </View>

            <View style={styles.topBarCenter}>
              <View style={styles.activeTab}>
                <Text style={styles.activeTabText}>Go Live</Text>
                <View style={styles.activeTabIndicator} />
              </View>
            </View>

            <View style={[styles.topBarSide, styles.topBarSideRight]} />
          </View>

          {/* INTRO & STATUS ROW */}
          <View style={styles.introRow}>
            <View style={styles.introCopy}>
              <Text style={styles.introTitle}>Live audio</Text>
              <Text style={styles.introSubtitle}>
                Listen to active rooms or broadcast your show.
              </Text>
            </View>

            <View style={styles.introActions}>
              {headerSummary.isLive ? (
                <View
                  accessibilityLabel={`${headerSummary.label} active`}
                  style={styles.headerLiveBadge}
                >
                  <View style={styles.liveStatusDot} />
                  <Text style={styles.headerLiveText}>
                    {headerSummary.label}
                  </Text>
                </View>
              ) : headerSummary.canJumpToUpcoming ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Jump to ${headerSummary.label}`}
                  onPress={() => scrollToY(upcomingYRef.current)}
                  style={({ pressed }) => [
                    styles.headerPill,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <Text style={styles.headerPillText}>
                    {headerSummary.label}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.headerOffAirPill}>
                  <Text style={styles.headerOffAirText}>
                    {headerSummary.label}
                  </Text>
                </View>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Jump to Your broadcasts"
                onPress={() => scrollToY(broadcastsYRef.current)}
                style={({ pressed }) => [
                  styles.headerPill,
                  pressed && styles.cardPressed,
                ]}
              >
                <Ionicons
                  name="mic-outline"
                  size={12}
                  color={colors.primaryOrange}
                />
                <Text style={styles.headerPillText}>Host</Text>
              </Pressable>
            </View>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {notice ? (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          ) : null}

          {/* 1. LIVE NOW */}
          <SectionHeader
            title="Live now"
            subtitle={
              current.length > 0
                ? "Tap a broadcast to join and listen"
                : "Active broadcasts open to everyone"
            }
            actionLabel={
              current.length === 0 && upcoming.length > 0
                ? "See upcoming"
                : undefined
            }
            actionTone="indigo"
            onActionPress={
              current.length === 0 && upcoming.length > 0
                ? () => scrollToY(upcomingYRef.current)
                : undefined
            }
            style={styles.firstSectionHeader}
          />

          {current.length === 0 ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyCardHeader}>
                <View style={styles.emptyIconBadge}>
                  <Ionicons
                    name="radio-outline"
                    size={18}
                    color={colors.primaryOrange}
                  />
                </View>

                <View style={styles.emptyCardCopy}>
                  <Text style={styles.emptyTitle}>No one is live right now</Text>
                  <Text style={styles.emptyText}>
                    Active streams appear here automatically when a host goes on
                    air.
                  </Text>
                </View>
              </View>

              {upcoming.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`View ${upcoming.length} upcoming broadcasts`}
                  onPress={() => scrollToY(upcomingYRef.current)}
                  style={({ pressed }) => [
                    styles.emptyJumpButton,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <Text style={styles.emptyJumpButtonText}>
                    View upcoming ({upcoming.length})
                  </Text>
                  <Ionicons
                    name="arrow-down"
                    size={14}
                    color={colors.primaryOrange}
                  />
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.cardStack}>
              {current.map((item) => (
                <ActiveLiveBroadcastCard
                  key={item.live_session.id}
                  item={item}
                  isOwnBroadcast={
                    authenticated && item.podcast.owner_user_id === user?.id
                  }
                  onJoin={() => {
                    openListenerRoom(item);
                  }}
                />
              ))}
            </View>
          )}

          {/* 2. UPCOMING */}
          <View
            onLayout={(event) => {
              upcomingYRef.current = event.nativeEvent.layout.y;
            }}
          >
            <SectionHeader
              title="Upcoming"
              subtitle="Scheduled broadcasts with start times"
            />

            {upcoming.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No upcoming broadcasts</Text>
                <Text style={styles.emptyText}>
                  Scheduled live podcasts will appear here before they go on air.
                </Text>
              </View>
            ) : (
              <View style={styles.cardStack}>
                {upcoming.slice(0, 8).map((item) => (
                  <UpcomingBroadcastCard
                    key={item.live_session.id}
                    item={item}
                  />
                ))}
              </View>
            )}
          </View>

          {/* 3. YOUR BROADCASTS */}
          <View
            onLayout={(event) => {
              broadcastsYRef.current = event.nativeEvent.layout.y;
            }}
          >
            <SectionHeader
              title="Your broadcasts"
              subtitle={
                authenticated
                  ? "Create shows, upload audio, or schedule live"
                  : "Sign in to create and host live podcasts"
              }
              actionLabel={
                authenticated
                  ? showCreateForm
                    ? "Close"
                    : "+ New podcast"
                  : undefined
              }
              actionTone="indigo"
              onActionPress={
                authenticated
                  ? () => setShowCreateForm((value) => !value)
                  : undefined
              }
            />

            {!authenticated ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>Sign in to host</Text>
                <Text style={styles.emptyText}>
                  Listening to live broadcasts is open to guests. Sign in with
                  your Salem-X account to create a podcast, schedule episodes,
                  and go live.
                </Text>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Sign in to host"
                  onPress={openSignInToHost}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    styles.signInButton,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>Sign in to host</Text>
                </Pressable>
              </View>
            ) : null}

            {authenticated && showCreateForm ? (
              <View style={styles.formCard}>
                <View style={styles.formHeaderRow}>
                  <Text style={styles.formTitle}>Create podcast</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowCreateForm(false)}
                    hitSlop={8}
                  >
                    <Text style={styles.formDismissText}>Close</Text>
                  </Pressable>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose podcast artwork"
                  onPress={() => {
                    void chooseNewArtwork();
                  }}
                  style={styles.artworkPicker}
                >
                  {newArtwork ? (
                    <Image
                      source={{
                        uri: newArtwork.uri,
                      }}
                      style={styles.artworkPreview}
                    />
                  ) : (
                    <View style={styles.artworkPlaceholder}>
                      <Text style={styles.artworkPlus}>+</Text>
                      <Text style={styles.artworkHint}>Artwork</Text>
                    </View>
                  )}
                </Pressable>

                <KeyboardAwareInput
                  onFocusedInput={revealInput}
                  value={newTitle}
                  onChangeText={setNewTitle}
                  placeholder="Podcast title"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />

                <KeyboardAwareInput
                  onFocusedInput={revealInput}
                  value={newCategory}
                  onChangeText={setNewCategory}
                  placeholder="Category"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />

                <KeyboardAwareInput
                  onFocusedInput={revealInput}
                  value={newDescription}
                  onChangeText={setNewDescription}
                  placeholder="Short description"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  style={[styles.input, styles.textArea]}
                />

                <Pressable
                  accessibilityRole="button"
                  disabled={busy !== null}
                  onPress={() => {
                    void handleCreatePodcast();
                  }}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    busy !== null && styles.disabledButton,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>
                    {busy === "create-podcast"
                      ? "Creating…"
                      : "Create & publish"}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {authenticated && myPodcasts.length === 0 && !showCreateForm ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No podcasts yet</Text>
                <Text style={styles.emptyText}>
                  Create a show to schedule live broadcasts or publish recorded
                  episodes.
                </Text>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Create a new podcast"
                  onPress={() => setShowCreateForm(true)}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    styles.signInButton,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>+ New podcast</Text>
                </Pressable>
              </View>
            ) : null}

            {authenticated && myPodcasts.length > 0 ? (
              <View style={styles.podcastSelector}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.selectorContent}
                >
                  {myPodcasts.map((podcast) => {
                    const selected = selectedPodcastID === podcast.id;

                    return (
                      <Pressable
                        key={podcast.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        disabled={busy !== null}
                        onPress={() => {
                          setSelectedPodcastID(podcast.id);
                        }}
                        style={[
                          styles.podcastChip,
                          selected && styles.podcastChipSelected,
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.podcastChipText,
                            selected && styles.podcastChipTextSelected,
                          ]}
                        >
                          {podcast.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {authenticated && selectedPodcast ? (
              <View style={styles.formCard}>
                <View style={styles.selectedShowRow}>
                  {selectedPodcast.artwork_url ? (
                    <Image
                      source={{
                        uri: selectedPodcast.artwork_url,
                      }}
                      style={styles.selectedArtwork}
                    />
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Choose draft artwork"
                      onPress={() => {
                        void chooseDraftArtwork();
                      }}
                      style={styles.selectedArtworkEmpty}
                    >
                      <Text style={styles.artworkPlus}>+</Text>
                    </Pressable>
                  )}

                  <View style={styles.selectedShowCopy}>
                    <Text style={styles.selectedShowTitle} numberOfLines={2}>
                      {selectedPodcast.title}
                    </Text>
                    <View style={styles.showMetaBadge}>
                      <Text style={styles.selectedShowMeta}>
                        {selectedPodcast.status}
                      </Text>
                    </View>
                  </View>
                </View>

                {selectedPodcast.status !== "PUBLISHED" ? (
                  <View style={styles.publishBlock}>
                    {!selectedPodcast.artwork_url ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          void chooseDraftArtwork();
                        }}
                        style={styles.secondaryButton}
                      >
                        <Text style={styles.secondaryButtonText}>
                          {draftArtwork
                            ? "Artwork selected ✓"
                            : "Choose artwork"}
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      accessibilityRole="button"
                      disabled={busy !== null}
                      onPress={() => {
                        void handlePublishSelectedPodcast();
                      }}
                      style={styles.primaryButton}
                    >
                      <Text style={styles.primaryButtonText}>
                        {busy === "publish-podcast"
                          ? "Publishing…"
                          : "Publish podcast"}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {/* GROUPED HOST ACTION TABS (open forms when needed) */}
                <View style={styles.panelTabsRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{
                      expanded: activeHostPanel === "live",
                    }}
                    onPress={() =>
                      setActiveHostPanel((currentPanel) =>
                        toggleHostPanel(currentPanel, "live"),
                      )
                    }
                    style={[
                      styles.panelTabButton,
                      activeHostPanel === "live" && styles.panelTabButtonActive,
                    ]}
                  >
                    <Ionicons
                      name="radio-outline"
                      size={14}
                      color={
                        activeHostPanel === "live"
                          ? colors.primaryOrange
                          : colors.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.panelTabText,
                        activeHostPanel === "live" && styles.panelTabTextActive,
                      ]}
                    >
                      Go live / Schedule
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{
                      expanded: activeHostPanel === "upload",
                    }}
                    onPress={() =>
                      setActiveHostPanel((currentPanel) =>
                        toggleHostPanel(currentPanel, "upload"),
                      )
                    }
                    style={[
                      styles.panelTabButton,
                      activeHostPanel === "upload" &&
                        styles.panelTabButtonActive,
                    ]}
                  >
                    <Ionicons
                      name="cloud-upload-outline"
                      size={14}
                      color={
                        activeHostPanel === "upload"
                          ? colors.primaryOrange
                          : colors.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.panelTabText,
                        activeHostPanel === "upload" &&
                          styles.panelTabTextActive,
                      ]}
                    >
                      Upload episode
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{
                      expanded: activeHostPanel === "manage",
                    }}
                    onPress={() =>
                      setActiveHostPanel((currentPanel) =>
                        toggleHostPanel(currentPanel, "manage"),
                      )
                    }
                    style={[
                      styles.panelTabButton,
                      activeHostPanel === "manage" &&
                        styles.panelTabButtonActive,
                    ]}
                  >
                    <Ionicons
                      name="options-outline"
                      size={14}
                      color={
                        activeHostPanel === "manage"
                          ? colors.primaryOrange
                          : colors.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.panelTabText,
                        activeHostPanel === "manage" &&
                          styles.panelTabTextActive,
                      ]}
                    >
                      {manageableEpisodes.length > 0
                        ? `Manage (${manageableEpisodes.length})`
                        : "Manage show"}
                    </Text>
                  </Pressable>
                </View>

                {activeHostPanel === "live" ? (
                  <View style={styles.panelBody}>
                    {selectedPodcast.status !== "PUBLISHED" ? (
                      <Text style={styles.helperText}>
                        Publish this podcast above before preparing or
                        scheduling a live episode.
                      </Text>
                    ) : (
                      <>
                        <Text style={styles.formTitle}>New live episode</Text>

                        <KeyboardAwareInput
                          onFocusedInput={revealInput}
                          value={episodeTitle}
                          onChangeText={setEpisodeTitle}
                          placeholder="Episode title"
                          placeholderTextColor={colors.textMuted}
                          style={styles.input}
                        />

                        <KeyboardAwareInput
                          onFocusedInput={revealInput}
                          value={episodeDescription}
                          onChangeText={setEpisodeDescription}
                          placeholder="What will you talk about?"
                          placeholderTextColor={colors.textMuted}
                          multiline
                          style={[styles.input, styles.textArea]}
                        />

                        <View style={styles.modeRow}>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              setScheduleMode("now");
                            }}
                            style={[
                              styles.modeButton,
                              scheduleMode === "now" && styles.modeButtonActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.modeText,
                                scheduleMode === "now" && styles.modeTextActive,
                              ]}
                            >
                              Go live now
                            </Text>
                          </Pressable>

                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              setScheduleMode("later");
                            }}
                            style={[
                              styles.modeButton,
                              scheduleMode === "later" &&
                                styles.modeButtonActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.modeText,
                                scheduleMode === "later" &&
                                  styles.modeTextActive,
                              ]}
                            >
                              Schedule
                            </Text>
                          </Pressable>
                        </View>

                        {scheduleMode === "later" ? (
                          <View style={styles.scheduleRow}>
                            <View style={styles.scheduleField}>
                              <Text style={styles.fieldLabel}>Date</Text>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Choose episode date"
                                disabled={busy !== null}
                                style={styles.input}
                                onPress={() => {
                                  Keyboard.dismiss();
                                  setPickerMode("date");
                                }}
                              >
                                <Text numberOfLines={1} style={styles.inputText}>
                                  📅{" "}
                                  {new Date(
                                    `${scheduleDate}T12:00:00`,
                                  ).toLocaleDateString()}
                                </Text>
                              </Pressable>
                            </View>

                            <View style={styles.scheduleField}>
                              <Text style={styles.fieldLabel}>Time</Text>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Choose episode time"
                                disabled={busy !== null}
                                style={styles.input}
                                onPress={() => {
                                  Keyboard.dismiss();
                                  setPickerMode("time");
                                }}
                              >
                                <Text numberOfLines={1} style={styles.inputText}>
                                  ◷{" "}
                                  {pickerValue.toLocaleTimeString(undefined, {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        ) : (
                          <Text style={styles.helperText}>
                            Your microphone will not become public until the
                            LiveKit connection succeeds.
                          </Text>
                        )}

                        <Pressable
                          accessibilityRole="button"
                          disabled={busy !== null}
                          onPress={() => {
                            void handleCreateLive();
                          }}
                          style={({ pressed }) => [
                            styles.primaryButton,
                            busy !== null && styles.disabledButton,
                            pressed && styles.cardPressed,
                          ]}
                        >
                          <Text style={styles.primaryButtonText}>
                            {busy === "create-live"
                              ? "Preparing…"
                              : scheduleMode === "now"
                                ? "Prepare live room"
                                : "Schedule episode"}
                          </Text>
                        </Pressable>
                      </>
                    )}
                  </View>
                ) : null}

                {activeHostPanel === "upload" ? (
                  <View style={styles.panelBody}>
                    <RecordedPodcastUpload
                      key={`${user?.id}-${selectedPodcast.id}-${uploadEpoch}`}
                      podcast={selectedPodcast}
                      disabled={busy !== null}
                      revealInput={revealInput}
                      onBusy={(value) => {
                        if (accountRef.current === user?.id) {
                          creatingRef.current = value;
                          setBusy(value ? "upload-episode" : null);
                        }
                      }}
                      onSaved={async () => {
                        if (accountRef.current === user?.id) {
                          await refreshSelectedPodcast();
                        }
                      }}
                    />
                  </View>
                ) : null}

                {activeHostPanel === "manage" ? (
                  <View style={styles.panelBody}>
                    {manageableEpisodes.length > 0 ? (
                      <View style={styles.episodeManageList}>
                        {manageableEpisodes.map((episode) => (
                          <View
                            key={episode.id}
                            style={styles.episodeManageCard}
                          >
                            <Text
                              style={styles.episodeManageTitle}
                              numberOfLines={1}
                            >
                              {episode.title}
                            </Text>
                            <Text style={styles.episodeManageStatus}>
                              {episode.status}
                            </Text>
                            <View style={styles.episodeManageActions}>
                              {episode.status === "DRAFT" &&
                              episode.audio_url &&
                              selectedPodcast.status === "PUBLISHED" ? (
                                <Pressable
                                  accessibilityRole="button"
                                  disabled={busy !== null}
                                  style={styles.episodePublishButton}
                                  onPress={() =>
                                    handleEpisodeAction(episode, false)
                                  }
                                >
                                  <Text style={styles.episodePublishText}>
                                    Publish episode
                                  </Text>
                                </Pressable>
                              ) : null}

                              <Pressable
                                accessibilityRole="button"
                                disabled={busy !== null}
                                style={styles.episodeDeleteButton}
                                onPress={() =>
                                  handleEpisodeAction(episode, true)
                                }
                              >
                                <Text style={styles.secondaryButtonText}>
                                  Delete{" "}
                                  {episode.status === "DRAFT"
                                    ? "episode draft"
                                    : "episode"}
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={styles.helperText}>
                        No uploaded or draft episodes for this show yet.
                      </Text>
                    )}

                    <Pressable
                      accessibilityRole="button"
                      disabled={busy !== null}
                      style={styles.dangerOutlineButton}
                      onPress={() => {
                        const podcast = selectedPodcast;
                        const owner = accountRef.current;
                        Alert.alert(
                          podcast.status === "DRAFT"
                            ? "Delete podcast draft?"
                            : "Delete podcast?",
                          `Delete “${podcast.title}” and all its episodes? This cannot be undone.`,
                          [
                            { text: "Cancel", style: "cancel" },
                            {
                              text: "Delete",
                              style: "destructive",
                              onPress: () => {
                                if (
                                  creatingRef.current ||
                                  accountRef.current !== owner
                                ) {
                                  return;
                                }
                                creatingRef.current = true;
                                setBusy("delete-podcast");
                                setError(null);
                                void (async () => {
                                  try {
                                    await deletePodcast(podcast.id);
                                    if (accountRef.current !== owner) {
                                      return;
                                    }
                                    if (
                                      createdDraftRef.current === podcast.id
                                    ) {
                                      createdDraftRef.current = null;
                                      setNewTitle("");
                                      setNewDescription("");
                                      setNewArtwork(null);
                                      setShowCreateForm(false);
                                    }
                                    setSelectedDetails(null);
                                    setOwnedLives([]);
                                    setMyPodcasts((value) =>
                                      value.filter((p) => p.id !== podcast.id),
                                    );
                                    setSelectedPodcastID(null);
                                    setActiveHostPanel(null);
                                    setNotice("Podcast deleted.");
                                    await refreshMyPodcasts();
                                  } catch (err) {
                                    if (accountRef.current === owner) {
                                      setError(messageFromError(err));
                                    }
                                  } finally {
                                    if (accountRef.current === owner) {
                                      creatingRef.current = false;
                                      setBusy(null);
                                    }
                                  }
                                })();
                              },
                            },
                          ],
                        );
                      }}
                    >
                      <Text style={styles.dangerOutlineButtonText}>
                        {busy === "delete-podcast"
                          ? "Deleting…"
                          : selectedPodcast.status === "DRAFT"
                            ? "Delete draft"
                            : "Delete podcast"}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}

            {authenticated && ownedLives.length > 0 ? (
              <View style={styles.creatorSessions}>
                <SectionHeader
                  title="Scheduled by you"
                  subtitle="Open active rooms or manage upcoming sessions"
                />

                <View style={styles.cardStack}>
                  {ownedLives.map((details) => (
                    <OwnerLiveSessionCard
                      key={details.live_session.id}
                      details={details}
                      busy={busy !== null}
                      onOpenHostRoom={openHostRoom}
                      onCancelLive={(item) => {
                        void handleCancelLive(item);
                      }}
                    />
                  ))}
                </View>
              </View>
            ) : null}
          </View>

          <View style={styles.bottomSpace} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screenShell: {
    flex: 1,
    backgroundColor: colors.darkCharcoal,
  },
  statusBarSpacer: {
    width: "100%",
  },
  flexOne: {
    flex: 1,
  },
  screen: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: SCREEN_TOP_PADDING,
    paddingBottom: 140,
  },

  // Top bar aligned with Music Home
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topBarSide: {
    flex: 1,
    minWidth: 0,
    alignItems: "flex-start",
  },
  topBarSideRight: {
    alignItems: "flex-end",
  },
  topBarCenter: {
    marginTop: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  activeTab: {
    minHeight: 40,
    paddingHorizontal: 6,
    paddingBottom: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  activeTabText: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  activeTabIndicator: {
    position: "absolute",
    bottom: 0,
    width: 24,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.primaryOrange,
  },

  // Intro row aligned below Home-style top bar (clearing floating ArtistAlertBell)
  introRow: {
    marginTop: spacing.xl,
    marginBottom: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  introCopy: {
    flex: 1,
    minWidth: 0,
  },
  introTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  introSubtitle: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 11,
  },
  introActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    flexShrink: 0,
  },
  headerLiveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: "rgba(240, 68, 56, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(240, 68, 56, 0.40)",
  },
  headerLiveText: {
    color: colors.error,
    fontSize: 11,
    fontWeight: "800",
  },
  headerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphite,
    borderWidth: 1,
    borderColor: "rgba(129, 140, 248, 0.35)",
    ...shadows.button,
  },
  headerPillText: {
    color: colors.primaryOrange,
    fontSize: 11,
    fontWeight: "800",
  },
  headerOffAirPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphite,
  },
  headerOffAirText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "700",
  },

  firstSectionHeader: {
    marginTop: spacing.lg,
  },

  cardStack: {
    gap: spacing.md,
  },

  // Active Live Card
  liveCard: {
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: "rgba(240, 68, 56, 0.38)",
    padding: spacing.lg,
    ...shadows.cardElevated,
  },
  liveCardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  liveCardCopy: {
    flex: 1,
    minWidth: 0,
  },
  liveBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 6,
  },
  liveStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: "rgba(240, 68, 56, 0.16)",
  },
  liveStatusDot: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.error,
  },
  liveStatusText: {
    color: colors.error,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
  liveCardTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  liveCardHost: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  liveCardFooter: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.06)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  liveCardListenerHint: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  joinLiveButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryOrange,
    ...shadows.button,
  },
  joinLiveButtonText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "900",
  },

  // Upcoming Card (scannable & narrow-screen safe)
  upcomingCard: {
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.card,
    padding: spacing.md,
    ...shadows.card,
  },
  upcomingTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  upcomingCopy: {
    flex: 1,
    minWidth: 0,
  },
  upcomingTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  upcomingHost: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  upcomingMetaRow: {
    marginTop: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  schedulePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
    maxWidth: "100%",
  },
  schedulePillText: {
    color: colors.textPrimary,
    fontSize: 11.5,
    fontWeight: "700",
    flexShrink: 1,
  },
  upcomingStatusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: "rgba(129, 140, 248, 0.14)",
  },
  upcomingStatusText: {
    color: colors.primaryOrange,
    fontSize: 11,
    fontWeight: "800",
  },

  // Empty & status cards
  emptyCard: {
    padding: spacing.lg,
    borderRadius: radius.card,
    backgroundColor: colors.cardGraphite,
    ...shadows.card,
  },
  emptyCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  emptyIconBadge: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCardCopy: {
    flex: 1,
    minWidth: 0,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  emptyText: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  emptyJumpButton: {
    alignSelf: "flex-start",
    marginTop: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
  },
  emptyJumpButtonText: {
    color: colors.primaryOrange,
    fontSize: 12,
    fontWeight: "800",
  },

  errorBox: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.tile,
    backgroundColor: "rgba(240, 68, 56, 0.14)",
  },
  errorText: {
    color: "#FF9D96",
    fontSize: 12,
    lineHeight: 18,
  },
  noticeBox: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.tile,
    backgroundColor: "rgba(50, 213, 131, 0.12)",
  },
  noticeText: {
    color: colors.success,
    fontSize: 12,
    lineHeight: 18,
  },

  // Creator forms & grouped panels
  formCard: {
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.card,
    backgroundColor: colors.cardGraphite,
    ...shadows.card,
  },
  formHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  formTitle: {
    marginBottom: spacing.sm,
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  formDismissText: {
    color: colors.primaryOrange,
    fontSize: 12,
    fontWeight: "800",
  },
  artworkPicker: {
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  artworkPreview: {
    width: 92,
    height: 92,
    borderRadius: radius.tile,
  },
  artworkPlaceholder: {
    width: 92,
    height: 92,
    borderRadius: radius.tile,
    backgroundColor: colors.cardGraphiteElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  artworkPlus: {
    color: colors.primaryOrange,
    fontSize: 30,
    lineHeight: 33,
  },
  artworkHint: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 11,
  },
  input: {
    minHeight: 42,
    marginBottom: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.cardGraphiteElevated,
    color: colors.textPrimary,
    fontSize: 13.5,
  },
  inputText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "600",
  },
  textArea: {
    minHeight: 76,
    textAlignVertical: "top",
  },
  primaryButton: {
    minHeight: 44,
    marginTop: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryOrange,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    ...shadows.button,
  },
  primaryButtonText: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: "900",
  },
  signInButton: {
    marginTop: spacing.md,
  },
  secondaryButton: {
    minHeight: 40,
    marginBottom: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
  },

  podcastSelector: {
    marginHorizontal: -spacing.lg,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  selectorContent: {
    paddingHorizontal: spacing.lg,
    gap: 8,
    paddingVertical: 4,
  },
  podcastChip: {
    maxWidth: 180,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphite,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.button,
  },
  podcastChipSelected: {
    backgroundColor: "rgba(129, 140, 248, 0.18)",
    borderWidth: 1,
    borderColor: colors.primaryOrange,
  },
  podcastChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
  podcastChipTextSelected: {
    color: colors.primaryOrange,
    fontWeight: "800",
  },

  selectedShowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  selectedArtwork: {
    width: 56,
    height: 56,
    borderRadius: radius.tile,
  },
  selectedArtworkEmpty: {
    width: 56,
    height: 56,
    borderRadius: radius.tile,
    backgroundColor: colors.cardGraphiteElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedShowCopy: {
    flex: 1,
    minWidth: 0,
  },
  selectedShowTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: "800",
  },
  showMetaBadge: {
    alignSelf: "flex-start",
    marginTop: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
  },
  selectedShowMeta: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  publishBlock: {
    marginBottom: spacing.md,
  },

  panelTabsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  panelTabButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
  },
  panelTabButtonActive: {
    backgroundColor: "rgba(129, 140, 248, 0.16)",
    borderWidth: 1,
    borderColor: colors.primaryOrange,
  },
  panelTabText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "800",
  },
  panelTabTextActive: {
    color: colors.primaryOrange,
  },
  panelBody: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.06)",
  },

  modeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  modeButton: {
    flex: 1,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.cardGraphiteElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  modeButtonActive: {
    backgroundColor: "rgba(129, 140, 248, 0.18)",
    borderWidth: 1,
    borderColor: colors.primaryOrange,
  },
  modeText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "800",
  },
  modeTextActive: {
    color: colors.primaryOrange,
  },
  scheduleRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  scheduleField: {
    flex: 1,
  },
  fieldLabel: {
    marginBottom: 4,
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
  },
  helperText: {
    marginBottom: spacing.sm,
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },

  episodeManageList: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  episodeManageCard: {
    padding: spacing.md,
    borderRadius: radius.tile,
    backgroundColor: colors.cardGraphiteElevated,
    gap: 6,
  },
  episodeManageTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },
  episodeManageStatus: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "700",
  },
  episodeManageActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: 4,
  },
  episodePublishButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryOrange,
    alignItems: "center",
    justifyContent: "center",
  },
  episodePublishText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
  },
  episodeDeleteButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphite,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerOutlineButton: {
    minHeight: 40,
    borderRadius: radius.pill,
    backgroundColor: "rgba(240, 68, 56, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(240, 68, 56, 0.35)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  dangerOutlineButtonText: {
    color: colors.error,
    fontSize: 12.5,
    fontWeight: "800",
  },

  creatorSessions: {
    marginTop: spacing.xs,
  },
  ownerLiveCard: {
    padding: spacing.md,
    borderRadius: radius.card,
    backgroundColor: colors.cardGraphite,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    ...shadows.card,
  },
  ownerLiveCopy: {
    flex: 1,
    minWidth: 0,
  },
  ownerStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 5,
  },
  ownerLiveTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },
  ownerLiveMeta: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 11.5,
  },
  ownerActions: {
    flexDirection: "row",
    gap: 6,
    flexShrink: 0,
  },
  inlinePrimary: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryOrange,
    alignItems: "center",
    justifyContent: "center",
  },
  inlinePrimaryText: {
    color: colors.textPrimary,
    fontSize: 11.5,
    fontWeight: "900",
  },
  inlineSecondary: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineSecondaryText: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: "800",
  },

  disabledButton: {
    opacity: 0.4,
  },
  cardPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
  bottomSpace: {
    height: 24,
  },
});
