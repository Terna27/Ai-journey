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
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as ImagePicker from "expo-image-picker";

import {
  cancelPodcastLive,
  createPodcast,
  createPodcastEpisode,
  deletePodcast,
  updatePodcastEpisode,
  deletePodcastEpisode,
  getCurrentPodcastLive,
  getMyPodcast,
  getMyPodcasts,
  getOwnedPodcastLive,
  getUpcomingPodcastLive,
  preparePodcastLiveNow,
  schedulePodcastLive,
  updatePodcast,
  uploadPodcastArtwork,
} from "../api/podcasts";
import { RecordedPodcastUpload } from "../components/podcast/RecordedPodcastUpload";
import { SchedulePicker } from "../components/forms/SchedulePicker";
import { KeyboardAwareInput } from "../components/forms/KeyboardAwareInput";
import { uploadPodcastArtworkNative } from "../api/podcastArtworkNative";
import { preparePodcastArtworkUpload } from "../utils/podcastArtworkUpload";
import { APIError } from "../api/errors";
import { PlatformBrand } from "../components/layout/PlatformBrand";
import { useScreenTopSpacing } from "../components/layout/Screen";
import { useAuth } from "../context/AuthContext";
import type { RootStackParamList } from "../navigation/types";
import { colors, radius, spacing } from "../theme";
import type {
  Podcast,
  PodcastDetails,
  PodcastEpisode,
  PodcastLiveBroadcast,
  PodcastLiveDetails,
} from "../types/podcast";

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

function formatDateTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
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

function artworkFormData(asset: ImagePicker.ImagePickerAsset) {
  const form = new FormData();

  form.append("artwork", {
    uri: asset.uri,
    name: asset.fileName ?? `podcast-artwork-${Date.now()}.jpg`,
    type: asset.mimeType ?? "image/jpeg",
  } as unknown as Blob);

  return form;
}

function LiveBroadcastCard({
  item,
  onJoin,
}: {
  item: PodcastLiveBroadcast;
  onJoin?: () => void;
}) {
  const live = item.live_session.status === "LIVE";

  return (
    <Pressable
      disabled={!onJoin}
      onPress={onJoin}
      style={({ pressed }) => [
        styles.broadcastCard,
        pressed && onJoin ? styles.pressed : null,
      ]}
    >
      {item.podcast.artwork_url ? (
        <Image
          source={{
            uri: item.podcast.artwork_url,
          }}
          style={styles.broadcastArtwork}
        />
      ) : (
        <View style={styles.broadcastArtworkFallback}>
          <Text style={styles.artworkFallbackText}>◉</Text>
        </View>
      )}

      <View style={styles.broadcastBody}>
        <View style={styles.broadcastTopRow}>
          <Text style={styles.broadcastTitle} numberOfLines={1}>
            {item.episode.title}
          </Text>

          <View
            style={[
              styles.statusPill,
              live ? styles.livePill : styles.scheduledPill,
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                live ? styles.liveText : styles.scheduledText,
              ]}
            >
              {live ? "LIVE" : "UPCOMING"}
            </Text>
          </View>
        </View>

        <Text style={styles.broadcastPodcast} numberOfLines={1}>
          {item.podcast.title}
        </Text>

        <Text style={styles.broadcastMeta}>
          {live
            ? "Tap to listen"
            : formatDateTime(item.live_session.scheduled_start_at)}
        </Text>
      </View>
    </Pressable>
  );
}

export function GoLiveScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { status, user } = useAuth();
  const accountRef=useRef(user?.id);accountRef.current=user?.id;
  const createdDraftRef=useRef<number|null>(null);
  const creatingRef=useRef(false);
  useEffect(()=>{createdDraftRef.current=null;creatingRef.current=false;setBusy(null);setMyPodcasts([]);setSelectedPodcastID(null);setSelectedDetails(null);setOwnedLives([]);setDraftArtwork(null)},[user?.id]);

  const authenticated = status === "authenticated";

  const [current, setCurrent] = useState<PodcastLiveBroadcast[]>([]);
  const [upcoming, setUpcoming] = useState<PodcastLiveBroadcast[]>([]);
  const [myPodcasts, setMyPodcasts] = useState<Podcast[]>([]);
  const [selectedPodcastID, setSelectedPodcastID] = useState<number | null>(
    null,
  );
  const selectedIDRef=useRef(selectedPodcastID);selectedIDRef.current=selectedPodcastID;
  const [uploadEpoch,setUploadEpoch]=useState(0);
  const [selectedDetails, setSelectedDetails] = useState<PodcastDetails | null>(
    null,
  );
  const [ownedLives, setOwnedLives] = useState<PodcastLiveDetails[]>([]);

  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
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
  const [pickerMode,setPickerMode]=useState<'date'|'time'|null>(null);
  const scrollRef=useRef<ScrollView>(null),focusedInput=useRef<TextInput|null>(null),scrollOffset=useRef(0),keyboardTop=useRef<number|null>(null);
  const revealInput=(input:TextInput)=>{focusedInput.current=input;input.measureInWindow((_x,y,_w,h)=>{const top=keyboardTop.current;if(top!==null&&y+h+16>top)scrollRef.current?.scrollTo({y:Math.max(0,scrollOffset.current+y+h+16-top),animated:true})})};
  useEffect(()=>{const show=Keyboard.addListener('keyboardDidShow',event=>{keyboardTop.current=event.endCoordinates.screenY;if(focusedInput.current)revealInput(focusedInput.current)});const hide=Keyboard.addListener('keyboardDidHide',()=>{keyboardTop.current=null});return()=>{show.remove();hide.remove()}},[]);
  const pickerValue=new Date(`${scheduleDate}T${scheduleTime}:00`);
  const chooseSchedule=(date:Date)=>{const pad=(n:number)=>String(n).padStart(2,'0');if(pickerMode==='date')setScheduleDate(`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`);else setScheduleTime(`${pad(date.getHours())}:${pad(date.getMinutes())}`);setPickerMode(null)};

  const refreshPublic = useCallback(async () => {
    const [liveItems, upcomingItems] = await Promise.all([
      getCurrentPodcastLive(),
      getUpcomingPodcastLive(),
    ]);

    setCurrent(liveItems);
    setUpcoming(upcomingItems);
  }, []);

  const refreshMyPodcasts = useCallback(async () => {
    if (!authenticated) {
      setMyPodcasts([]);
      setSelectedDetails(null);
      setOwnedLives([]);
      return;
    }

    const owner=accountRef.current;
    const podcasts = await getMyPodcasts();
    if(accountRef.current!==owner)return;
    setMyPodcasts(podcasts);

    setSelectedPodcastID((currentID) => {
      if (currentID && podcasts.some((podcast) => podcast.id === currentID)) {
        return currentID;
      }

      return podcasts[0]?.id ?? null;
    });
  }, [authenticated,user?.id]);

  const refreshSelectedPodcast = useCallback(async () => {
    if (!authenticated || !selectedPodcastID) {
      setSelectedDetails(null);
      setOwnedLives([]);
      return;
    }

    const owner=accountRef.current;
    const details = await getMyPodcast(selectedPodcastID);
    if(accountRef.current!==owner||selectedIDRef.current!==selectedPodcastID)return;
    setSelectedDetails(details);

    const liveCandidates = details.episodes.filter(
      (episode) => episode.status === "SCHEDULED" || episode.status === "LIVE",
    );

    const resolved = await Promise.allSettled(
      liveCandidates.map((episode) => getOwnedPodcastLive(episode.id)),
    );

    if(accountRef.current!==owner||selectedIDRef.current!==selectedPodcastID)return;
    setOwnedLives(
      resolved.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      ),
    );
  }, [authenticated, selectedPodcastID,user?.id]);

  const refreshAll = useCallback(async () => {
    setError(null);

    await Promise.all([refreshPublic(), refreshMyPodcasts()]);
  }, [refreshPublic, refreshMyPodcasts]);

  useFocusEffect(
    useCallback(() => {
      void refreshAll().catch((error) => {
        setError(messageFromError(error));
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
    void refreshSelectedPodcast().catch((error) => {
      setError(messageFromError(error));
    });
  }, [refreshSelectedPodcast]);

  function handleEpisodeAction(episode:PodcastEpisode,remove:boolean){
    const owner=accountRef.current;
    const run=async()=>{
      if(creatingRef.current||accountRef.current!==owner)return;
      creatingRef.current=true;setBusy(remove?'delete-episode':'publish-episode');setError(null);
      try{if(remove)await deletePodcastEpisode(episode.id);else await updatePodcastEpisode(episode.id,{status:'PUBLISHED'});
        if(accountRef.current!==owner)return;if(remove)setUploadEpoch(value=>value+1);await refreshSelectedPodcast();
      }catch(error){if(accountRef.current===owner)setError(messageFromError(error))}
      finally{if(accountRef.current===owner){creatingRef.current=false;setBusy(null)}}
    };
    if(remove)Alert.alert('Delete episode?',`Delete “${episode.title}”? This cannot be undone.`,[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void run()}]);else void run();
  }

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);

    try {
      await refreshAll();
      await refreshSelectedPodcast();
    } catch (error) {
      setError(messageFromError(error));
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
    } catch (error) {
      setError(messageFromError(error));
    }
  }

  async function chooseDraftArtwork() {
    setError(null);

    try {
      const asset = await pickArtwork();

      if (asset) {
        setDraftArtwork(asset);
      }
    } catch (error) {
      setError(messageFromError(error));
    }
  }

  async function handleCreatePodcast() {
    if(creatingRef.current||busy!==null)return;
    if(!authenticated){setError("Sign in before creating a podcast.");return}
    if(!newTitle.trim()){setError("Podcast title is required.");return}
    if(!newArtwork){setError("Choose podcast artwork before creating the show.");return}
    const account=user?.id;creatingRef.current=true;setBusy("create-podcast");setError(null);setNotice(null);
    let stage="Preparing artwork";let prepared:ReturnType<typeof preparePodcastArtworkUpload>|undefined;
    try {
      prepared=preparePodcastArtworkUpload(newArtwork);
      const input={title:newTitle.trim(),description:newDescription.trim(),category:newCategory.trim()||"Talk",is_explicit:false};
      stage="Creating podcast draft";
      let id=createdDraftRef.current;
      if(id===null){const created=await createPodcast(input);if(accountRef.current!==account)return;id=created.id;createdDraftRef.current=id;setSelectedPodcastID(id)}
      else{stage="Updating saved draft";await updatePodcast(id,input);if(accountRef.current!==account)return}
      stage="Uploading podcast artwork";setNotice("Draft saved. Uploading artwork…");
      await uploadPodcastArtworkNative(id,prepared.uri,prepared.type);if(accountRef.current!==account)return;
      stage="Publishing podcast";setNotice("Artwork uploaded. Publishing…");
      const published=await updatePodcast(id,{status:"PUBLISHED"});if(accountRef.current!==account)return;
      createdDraftRef.current=null;setNewTitle("");setNewDescription("");setNewCategory("Talk");setNewArtwork(null);setShowCreateForm(false);setSelectedPodcastID(published.id);
      setNotice("Podcast created and published. You can schedule your first live episode now.");
      stage="Refreshing your podcast list";await refreshMyPodcasts();
    } catch(error) {
      if(accountRef.current!==account)return;
      const detail=messageFromError(error);const saved=createdDraftRef.current;
      setError(`${stage} failed: ${detail}${saved!==null?` Your draft (#${saved}) is saved. Tap Create & publish again to continue that draft.`:""}`);
      setNotice(saved!==null?"Your podcast draft is saved; the remaining step can be retried.":null);
      if(saved!==null)void refreshMyPodcasts().catch(()=>{});
    } finally {prepared?.cleanup();if(accountRef.current===account){creatingRef.current=false;setBusy(null)}}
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
        const prepared=preparePodcastArtworkUpload(draftArtwork);
        try{await uploadPodcastArtworkNative(podcast.id,prepared.uri,prepared.type)}finally{prepared.cleanup()}
      }

      await updatePodcast(podcast.id, { status: "PUBLISHED" });

      setDraftArtwork(null);
      setNotice("Podcast published. Live scheduling is now available.");

      await refreshMyPodcasts();
      await refreshSelectedPodcast();
    } catch (error) {
      setError(messageFromError(error));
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
        await schedulePodcastLive(episode.id, scheduledDate.toISOString());
        liveSessionCreated = true;

        setEpisodeTitle("");
        setEpisodeDescription("");
        const next = initialScheduleParts();
        setScheduleDate(next.date);
        setScheduleTime(next.time);
        setNotice(
          "Live episode scheduled. It will stay upcoming until you connect your microphone and start the broadcast.",
        );

        await Promise.all([refreshSelectedPodcast(), refreshPublic()]);
      }
    } catch (error) {
      // If episode creation succeeded but live-session creation
      // failed, remove the unused draft. Never delete after a
      // live session exists: that state must remain recoverable.
      if (createdEpisodeID && !liveSessionCreated) {
        await deletePodcastEpisode(createdEpisodeID).catch(() => undefined);
      }

      setError(messageFromError(error));
    } finally {
      setBusy(null);
    }
  }

  async function handleCancelLive(details: PodcastLiveDetails) {
    setBusy(`cancel-${details.live_session.id}`);
    setError(null);

    try {
      await cancelPodcastLive(details.episode.id);

      setNotice("Scheduled broadcast cancelled.");

      await Promise.all([refreshSelectedPodcast(), refreshPublic()]);
    } catch (error) {
      setError(messageFromError(error));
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

  const selectedPodcast = selectedDetails?.podcast ?? null;
  const topPadding = useScreenTopSpacing();

  return (
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <SchedulePicker mode={pickerMode} value={pickerValue} onChoose={chooseSchedule} onClose={()=>setPickerMode(null)}/>
    <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} onScroll={event=>{scrollOffset.current=event.nativeEvent.contentOffset.y}}
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: topPadding }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void handleRefresh();
          }}
          tintColor={colors.primaryOrange}
          colors={[colors.primaryOrange]}
          progressBackgroundColor={colors.surface}
        />
      }
    >
      <PlatformBrand compact />

      <View style={styles.heroRow}>
        <View style={styles.heroCopy}>
          <Text style={styles.title}>Go Live</Text>
          <Text style={styles.subtitle}>
            Schedule your own live podcast or join a broadcast happening now.
          </Text>
        </View>

        <View style={styles.liveDotWrap}>
          <View style={styles.liveDot} />
          <Text style={styles.liveDotText}>LIVE</Text>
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

      <Text style={styles.sectionTitle}>Live now</Text>

      {current.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No one is live right now</Text>
          <Text style={styles.emptyText}>
            Scheduled sessions will move here automatically when their host
            starts broadcasting.
          </Text>
        </View>
      ) : (
        current.map((item) => (
          <LiveBroadcastCard
            key={item.live_session.id}
            item={item}
            onJoin={() => {
              openListenerRoom(item);
            }}
          />
        ))
      )}

      <Text style={styles.sectionTitle}>Upcoming</Text>

      {upcoming.length === 0 ? (
        <Text style={styles.mutedLine}>No upcoming live podcasts.</Text>
      ) : (
        upcoming
          .slice(0, 8)
          .map((item) => (
            <LiveBroadcastCard key={item.live_session.id} item={item} />
          ))
      )}

      <View style={styles.creatorHeader}>
        <Text style={styles.sectionTitle}>Your broadcasts</Text>
        {authenticated ? (
          <Pressable
            onPress={() => {
              setShowCreateForm((value) => !value);
            }}
            style={styles.smallAction}
          >
            <Text style={styles.smallActionText}>
              {showCreateForm ? "Close" : "+ New podcast"}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {!authenticated ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Sign in to host</Text>
          <Text style={styles.emptyText}>
            Listening is open to everyone. Creating and hosting a live podcast
            requires a verified Salem-X account.
          </Text>
        </View>
      ) : null}

      {authenticated && showCreateForm ? (
        <View style={styles.formCard}>
          <Text style={styles.formTitle}>Create podcast</Text>

          <Pressable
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

          <KeyboardAwareInput onFocusedInput={revealInput}
            value={newTitle}
            onChangeText={setNewTitle}
            placeholder="Podcast title"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <KeyboardAwareInput onFocusedInput={revealInput}
            value={newCategory}
            onChangeText={setNewCategory}
            placeholder="Category"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <KeyboardAwareInput onFocusedInput={revealInput}
            value={newDescription}
            onChangeText={setNewDescription}
            placeholder="Short description"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textArea]}
          />

          <Pressable
            disabled={busy !== null}
            onPress={() => {
              void handleCreatePodcast();
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>
              {busy === "create-podcast" ? "Creating…" : "Create & publish"}
            </Text>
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
                  disabled={busy!==null}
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
              <Text style={styles.selectedShowMeta}>
                {selectedPodcast.status}
              </Text>
            </View>
          </View>

          <Pressable accessibilityRole="button" disabled={busy!==null} style={styles.secondaryButton} onPress={()=>{
            const podcast=selectedPodcast,owner=accountRef.current;
            Alert.alert(podcast.status==='DRAFT'?'Delete podcast draft?':'Delete podcast?',`Delete “${podcast.title}” and all its episodes? This cannot be undone.`,[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>{
              if(creatingRef.current||accountRef.current!==owner)return;creatingRef.current=true;setBusy('delete-podcast');setError(null);
              void (async()=>{try{await deletePodcast(podcast.id);if(accountRef.current!==owner)return;
                if(createdDraftRef.current===podcast.id){createdDraftRef.current=null;setNewTitle('');setNewDescription('');setNewArtwork(null);setShowCreateForm(false)}
                setSelectedDetails(null);setOwnedLives([]);setMyPodcasts(value=>value.filter(p=>p.id!==podcast.id));setSelectedPodcastID(null);setNotice('Podcast deleted.');await refreshMyPodcasts();
              }catch(error){if(accountRef.current===owner)setError(messageFromError(error))}finally{if(accountRef.current===owner){creatingRef.current=false;setBusy(null)}}})();
            }}]);
          }}><Text style={styles.secondaryButtonText}>{busy==='delete-podcast'?'Deleting…':selectedPodcast.status==='DRAFT'?'Delete draft':'Delete podcast'}</Text></Pressable>
          <RecordedPodcastUpload key={`${user?.id}-${selectedPodcast.id}-${uploadEpoch}`} podcast={selectedPodcast} disabled={busy!==null} revealInput={revealInput} onBusy={value=>{if(accountRef.current===user?.id){creatingRef.current=value;setBusy(value?'upload-episode':null)}}} onSaved={async()=>{if(accountRef.current===user?.id)await refreshSelectedPodcast()}}/>
          {selectedDetails?.episodes.filter(episode=>!!episode.audio_url||episode.status==='DRAFT').map(episode=><View key={episode.id} style={{gap:8,paddingVertical:12}}><Text style={styles.selectedShowTitle}>{episode.title}</Text><Text style={styles.helperText}>{episode.status}</Text><View style={{flexDirection:'row',gap:12}}>{episode.status==='DRAFT'&&episode.audio_url&&selectedPodcast.status==='PUBLISHED'?<Pressable disabled={busy!==null} style={styles.secondaryButton} onPress={()=>handleEpisodeAction(episode,false)}><Text style={styles.secondaryButtonText}>Publish episode</Text></Pressable>:null}<Pressable disabled={busy!==null} style={styles.secondaryButton} onPress={()=>handleEpisodeAction(episode,true)}><Text style={styles.secondaryButtonText}>Delete {episode.status==='DRAFT'?'episode draft':'episode'}</Text></Pressable></View></View>)}
          {selectedPodcast.status !== "PUBLISHED" ? (
            <View style={styles.publishBlock}>
              {!selectedPodcast.artwork_url ? (
                <Pressable
                  onPress={() => {
                    void chooseDraftArtwork();
                  }}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>
                    {draftArtwork ? "Artwork selected ✓" : "Choose artwork"}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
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
          ) : (
            <>
              <Text style={styles.formTitle}>New live episode</Text>

              <KeyboardAwareInput onFocusedInput={revealInput}
                value={episodeTitle}
                onChangeText={setEpisodeTitle}
                placeholder="Episode title"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <KeyboardAwareInput onFocusedInput={revealInput}
                value={episodeDescription}
                onChangeText={setEpisodeDescription}
                placeholder="What will you talk about?"
                placeholderTextColor={colors.textMuted}
                multiline
                style={[styles.input, styles.textArea]}
              />

              <View style={styles.modeRow}>
                <Pressable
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
                  onPress={() => {
                    setScheduleMode("later");
                  }}
                  style={[
                    styles.modeButton,
                    scheduleMode === "later" && styles.modeButtonActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeText,
                      scheduleMode === "later" && styles.modeTextActive,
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
                    <Pressable accessibilityRole="button" accessibilityLabel="Choose episode date" disabled={busy!==null} style={styles.input} onPress={()=>{Keyboard.dismiss();setPickerMode('date')}}><Text style={styles.inputText}>📅 {new Date(`${scheduleDate}T12:00:00`).toLocaleDateString()}</Text></Pressable>
                  </View>

                  <View style={styles.scheduleField}>
                    <Text style={styles.fieldLabel}>Time</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel="Choose episode time" disabled={busy!==null} style={styles.input} onPress={()=>{Keyboard.dismiss();setPickerMode('time')}}><Text style={styles.inputText}>◷ {pickerValue.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}</Text></Pressable>
                  </View>
                </View>
              ) : (
                <Text style={styles.helperText}>
                  Your microphone will not become public until the LiveKit
                  connection succeeds.
                </Text>
              )}

              <Pressable
                disabled={busy !== null}
                onPress={() => {
                  void handleCreateLive();
                }}
                style={styles.primaryButton}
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

      {authenticated && ownedLives.length > 0 ? (
        <View style={styles.creatorSessions}>
          <Text style={styles.sectionTitle}>Scheduled by you</Text>

          {ownedLives.map((details) => {
            const live = details.live_session.status === "LIVE";
            const scheduledAt = new Date(
              details.live_session.scheduled_start_at,
            ).getTime();
            const canStart =
              live || scheduledAt - Date.now() <= hostEarlyStartMS;

            return (
              <View key={details.live_session.id} style={styles.ownerLiveCard}>
                <View style={styles.ownerLiveCopy}>
                  <Text style={styles.ownerLiveTitle} numberOfLines={1}>
                    {details.episode.title}
                  </Text>
                  <Text style={styles.ownerLiveMeta}>
                    {live
                      ? "Broadcast is live"
                      : formatDateTime(details.live_session.scheduled_start_at)}
                  </Text>
                </View>

                <View style={styles.ownerActions}>
                  <Pressable
                    disabled={!canStart}
                    onPress={() => {
                      openHostRoom(details);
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
                      disabled={busy !== null}
                      onPress={() => {
                        void handleCancelLive(details);
                      }}
                      style={styles.inlineSecondary}
                    >
                      <Text style={styles.inlineSecondaryText}>Cancel</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.bottomSpace} />
    </ScrollView></KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  inputText:{color:colors.textPrimary,fontSize:16.8},
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 120,
  },
  heroRow: {
    marginTop: spacing.md,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  heroCopy: {
    flex: 1,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 28.8,
    lineHeight: 34.8,
    fontWeight: "800",
  },
  subtitle: {
    marginTop: 5,
    color: colors.textSecondary,
    fontSize: 14.4,
    lineHeight: 21.6,
    maxWidth: 330,
  },
  liveDotWrap: {
    marginTop: 4,
    paddingHorizontal: 9,
    height: 27,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(240,68,56,0.10)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 10,
    backgroundColor: colors.error,
  },
  liveDotText: {
    color: colors.error,
    fontSize: 10.8,
    fontWeight: "900",
  },
  sectionTitle: {
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
    color: colors.textPrimary,
    fontSize: 16.8,
    fontWeight: "800",
  },
  broadcastCard: {
    minHeight: 76,
    marginBottom: spacing.sm,
    padding: 8,
    borderRadius: radius.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
  },
  broadcastArtwork: {
    width: 58,
    height: 58,
    borderRadius: 10,
    backgroundColor: colors.surfaceSoft,
  },
  broadcastArtworkFallback: {
    width: 58,
    height: 58,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceSoft,
  },
  artworkFallbackText: {
    color: colors.primaryOrange,
    fontSize: 28.8,
    fontWeight: "800",
  },
  broadcastBody: {
    flex: 1,
    marginLeft: 10,
    minWidth: 0,
  },
  broadcastTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  broadcastTitle: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14.4,
    fontWeight: "800",
  },
  broadcastPodcast: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 12.0,
  },
  broadcastMeta: {
    marginTop: 5,
    color: colors.textMuted,
    fontSize: 10.8,
  },
  statusPill: {
    height: 20,
    paddingHorizontal: 7,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  livePill: {
    backgroundColor: "rgba(240,68,56,0.12)",
  },
  scheduledPill: {
    backgroundColor: "rgba(244,140,6,0.12)",
  },
  statusPillText: {
    fontSize: 9.6,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  liveText: {
    color: colors.error,
  },
  scheduledText: {
    color: colors.amber,
  },
  emptyCard: {
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surface,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 14.4,
    fontWeight: "800",
  },
  emptyText: {
    marginTop: 5,
    color: colors.textSecondary,
    fontSize: 12.0,
    lineHeight: 18.0,
  },
  mutedLine: {
    color: colors.textMuted,
    fontSize: 12.0,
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
    fontSize: 12.0,
    lineHeight: 18.0,
  },
  noticeBox: {
    marginTop: spacing.md,
    padding: 10,
    borderRadius: radius.sm,
    backgroundColor: "rgba(50,213,131,0.08)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },
  noticeText: {
    color: colors.success,
    fontSize: 12.0,
    lineHeight: 18.0,
  },
  creatorHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  smallAction: {
    marginBottom: 6,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSoft,
  },
  smallActionText: {
    color: colors.primaryOrange,
    fontSize: 10.8,
    fontWeight: "800",
  },
  formCard: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surface,
  },
  formTitle: {
    marginBottom: spacing.sm,
    color: colors.textPrimary,
    fontSize: 14.4,
    fontWeight: "800",
  },
  artworkPicker: {
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  artworkPreview: {
    width: 92,
    height: 92,
    borderRadius: radius.md,
  },
  artworkPlaceholder: {
    width: 92,
    height: 92,
    borderRadius: radius.md,
    borderWidth: 0,
    borderStyle: "dashed",
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  artworkPlus: {
    color: colors.primaryOrange,
    fontSize: 30.0,
    lineHeight: 33.6,
  },
  artworkHint: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10.8,
  },
  input: {
    minHeight: 40,
    marginBottom: spacing.sm,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: radius.sm,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surfaceSoft,
    color: colors.textPrimary,
    fontSize: 13.2,
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: "top",
  },
  primaryButton: {
    minHeight: 40,
    marginTop: 3,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryOrange,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 13.2,
    fontWeight: "900",
  },
  secondaryButton: {
    minHeight: 38,
    marginBottom: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 12.0,
    fontWeight: "800",
  },
  podcastSelector: {
    marginHorizontal: -spacing.lg,
    marginTop: spacing.sm,
  },
  selectorContent: {
    paddingHorizontal: spacing.lg,
    gap: 7,
  },
  podcastChip: {
    maxWidth: 160,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  podcastChipSelected: {
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(129,140,248,0.10)",
  },
  podcastChipText: {
    color: colors.textSecondary,
    fontSize: 10.8,
    fontWeight: "700",
  },
  podcastChipTextSelected: {
    color: colors.primaryOrange,
  },
  selectedShowRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  selectedArtwork: {
    width: 54,
    height: 54,
    borderRadius: 10,
  },
  selectedArtworkEmpty: {
    width: 54,
    height: 54,
    borderRadius: 10,
    backgroundColor: colors.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedShowCopy: {
    flex: 1,
    marginLeft: 10,
  },
  selectedShowTitle: {
    color: colors.textPrimary,
    fontSize: 14.4,
    fontWeight: "800",
  },
  selectedShowMeta: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 9.6,
    fontWeight: "800",
  },
  publishBlock: {
    marginTop: 2,
  },
  modeRow: {
    flexDirection: "row",
    gap: 7,
    marginBottom: spacing.sm,
  },
  modeButton: {
    flex: 1,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  modeButtonActive: {
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(129,140,248,0.10)",
  },
  modeText: {
    color: colors.textSecondary,
    fontSize: 10.8,
    fontWeight: "800",
  },
  modeTextActive: {
    color: colors.primaryOrange,
  },
  scheduleRow: {
    flexDirection: "row",
    gap: 8,
  },
  scheduleField: {
    flex: 1,
  },
  fieldLabel: {
    marginBottom: 4,
    color: colors.textMuted,
    fontSize: 9.6,
    fontWeight: "700",
  },
  helperText: {
    marginBottom: spacing.sm,
    color: colors.textMuted,
    fontSize: 10.8,
    lineHeight: 16.8,
  },
  creatorSessions: {
    marginTop: spacing.sm,
  },
  ownerLiveCard: {
    marginBottom: spacing.sm,
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
  },
  ownerLiveCopy: {
    flex: 1,
    minWidth: 0,
  },
  ownerLiveTitle: {
    color: colors.textPrimary,
    fontSize: 12.0,
    fontWeight: "800",
  },
  ownerLiveMeta: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 9.6,
  },
  ownerActions: {
    marginLeft: 8,
    flexDirection: "row",
    gap: 5,
  },
  inlinePrimary: {
    height: 31,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryOrange,
    alignItems: "center",
    justifyContent: "center",
  },
  inlinePrimaryText: {
    color: "#FFFFFF",
    fontSize: 9.6,
    fontWeight: "900",
  },
  inlineSecondary: {
    height: 31,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineSecondaryText: {
    color: colors.textSecondary,
    fontSize: 9.6,
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.38,
  },
  pressed: {
    opacity: 0.82,
  },
  bottomSpace: {
    height: 20,
  },
});
