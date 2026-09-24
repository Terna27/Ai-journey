import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as ImagePicker from "expo-image-picker";

import { APIError } from "../api/errors";
import { getMusic } from "../api/music";
import { createReelUpload } from "../api/reelUpload";
import { useAuth } from "../context/AuthContext";
import type { RootStackParamList } from "../navigation/types";
import { colors } from "../theme";
import type { MusicTrack } from "../types/music";
import type { ReelVisibility } from "../types/reel";

function errorMessage(error: unknown) {
  if (error instanceof APIError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Could not upload your Reel.";
}

export function CreateReelScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { status, artist } = useAuth();

  const [video, setVideo] = useState<ImagePicker.ImagePickerAsset | null>(null);

  const [caption, setCaption] = useState("");

  const [visibility, setVisibility] = useState<ReelVisibility>("PUBLIC");

  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [selectedTrackID, setSelectedTrackID] = useState<number | null>(null);

  const [musicLoading, setMusicLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [error, setError] = useState("");
  const [musicError, setMusicError] = useState("");

  useEffect(() => {
    let active = true;

    const loadMusic = async () => {
      setMusicLoading(true);
      setMusicError("");

      try {
        const result = await getMusic({
          limit: 50,
        });

        if (active) {
          setTracks(result);
        }
      } catch {
        if (active) {
          setMusicError("Music could not be loaded.");
        }
      } finally {
        if (active) {
          setMusicLoading(false);
        }
      }
    };

    void loadMusic();

    return () => {
      active = false;
    };
  }, []);

  const selectedTrack = useMemo(
    () => tracks.find((track) => track.id === selectedTrackID) ?? null,
    [selectedTrackID, tracks],
  );

  const chooseVideo = async () => {
    setError("");

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setError("Photo and video library access is required to create a Reel.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"],
      allowsEditing: false,
      quality: 1,
    });

    if (result.canceled) {
      return;
    }

    const asset = result.assets[0];

    if (!asset) {
      return;
    }

    setVideo(asset);
  };

  const submit = async () => {
    if (status !== "authenticated") {
      navigation.navigate("LoginGate", {
        message: "Sign in to create a Reel.",
      });
      return;
    }

    if (!video) {
      setError("Choose a video before posting.");
      return;
    }

    if (caption.trim().length > 2200) {
      setError("Caption must not exceed 2200 characters.");
      return;
    }

    setUploading(true);
    setError("");

    try {
      await createReelUpload({
        video: {
          uri: video.uri,
          name: video.fileName ?? `salemx-reel-${Date.now()}.mp4`,
          type: video.mimeType ?? "video/mp4",
        },
        caption,
        musicID: selectedTrackID,
        visibility,
      });

      /*
       * Uploaded Reels currently enter moderation as PENDING.
       * The public feed will show them after approval.
       */
      navigation.goBack();
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          disabled={uploading}
          onPress={() => navigation.goBack()}
          style={styles.headerSide}
        >
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>

        <Text style={styles.headerTitle}>Create Reel</Text>

        <View style={styles.headerSide} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => void chooseVideo()}
          style={({ pressed }) => [styles.videoBox, pressed && styles.pressed]}
        >
          {video ? (
            <>
              <View style={styles.videoSelected}>
                <Text style={styles.videoIcon}>▶</Text>

                <Text numberOfLines={2} style={styles.videoName}>
                  {video.fileName || "Selected Reel video"}
                </Text>

                <Text style={styles.videoChange}>Tap to change video</Text>
              </View>
            </>
          ) : (
            <View style={styles.videoEmpty}>
              <Text style={styles.addIcon}>＋</Text>

              <Text style={styles.videoTitle}>Choose Reel video</Text>

              <Text style={styles.videoHint}>
                MP4, MOV, WebM or M4V · up to 100 MB
              </Text>
            </View>
          )}
        </Pressable>

        <View style={styles.section}>
          <Text style={styles.label}>Caption</Text>

          <TextInput
            multiline
            maxLength={2200}
            value={caption}
            onChangeText={setCaption}
            placeholder="Write something about this Reel..."
            placeholderTextColor="rgba(255,255,255,0.35)"
            style={styles.caption}
          />

          <Text style={styles.counter}>{caption.length}/2200</Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.label}>Add music</Text>

              <Text style={styles.sectionHint}>
                The song you select is the song shown below this Reel.
              </Text>
            </View>

            {selectedTrack ? (
              <Pressable onPress={() => setSelectedTrackID(null)}>
                <Text style={styles.removeMusic}>Remove</Text>
              </Pressable>
            ) : null}
          </View>

          {musicLoading ? (
            <View style={styles.musicState}>
              <ActivityIndicator size="small" color={colors.primaryOrange} />
            </View>
          ) : musicError ? (
            <Text style={styles.inlineError}>{musicError}</Text>
          ) : (
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.musicList}
            >
              {tracks.map((track) => {
                const selected = track.id === selectedTrackID;

                return (
                  <Pressable
                    key={track.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() =>
                      setSelectedTrackID(selected ? null : track.id)
                    }
                    style={({ pressed }) => [
                      styles.trackCard,
                      selected && styles.trackCardSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    {track.image_url ? (
                      <Image
                        source={{ uri: track.image_url }}
                        style={styles.trackArtwork}
                      />
                    ) : (
                      <View
                        style={[
                          styles.trackArtwork,
                          styles.trackArtworkFallback,
                        ]}
                      >
                        <Text style={styles.musicNote}>♪</Text>
                      </View>
                    )}

                    <Text numberOfLines={1} style={styles.trackTitle}>
                      {track.song_title}
                    </Text>

                    <Text numberOfLines={1} style={styles.trackArtist}>
                      {track.artist_name}
                    </Text>

                    {selected ? (
                      <View style={styles.selectedBadge}>
                        <Text style={styles.selectedBadgeText}>✓</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Who can see this?</Text>

          <View style={styles.visibilityRow}>
            {(
              [
                ["PUBLIC", "Public"],
                ["FOLLOWERS", "Followers"],
                ["PRIVATE", "Private"],
              ] as const
            ).map(([value, label]) => {
              const selected = visibility === value;

              return (
                <Pressable
                  key={value}
                  onPress={() => setVisibility(value)}
                  style={({ pressed }) => [
                    styles.visibilityButton,
                    selected && styles.visibilityButtonSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.visibilityText,
                      selected && styles.visibilityTextSelected,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {artist ? (
          <Text style={styles.identityHint}>Posting as {artist.name}</Text>
        ) : (
          <Text style={styles.identityHint}>
            Posting from your Salem-X account
          </Text>
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          accessibilityRole="button"
          disabled={uploading || !video}
          onPress={() => void submit()}
          style={({ pressed }) => [
            styles.postButton,
            (!video || uploading) && styles.postButtonDisabled,
            pressed && video && !uploading && styles.pressed,
          ]}
        >
          {uploading ? (
            <ActivityIndicator size="small" color="#0B0B0D" />
          ) : (
            <Text style={styles.postButtonText}>Post Reel</Text>
          )}
        </Pressable>

        <Text style={styles.moderationHint}>
          New Reels are reviewed before appearing publicly.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },

  header: {
    height: 58,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.10)",
  },

  headerSide: {
    width: 68,
  },

  headerTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },

  cancel: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },

  content: {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    padding: 16,
    paddingBottom: 48,
  },

  videoBox: {
    height: 280,
    borderRadius: 16,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#171719",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },

  videoEmpty: {
    alignItems: "center",
    paddingHorizontal: 24,
  },

  videoSelected: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },

  addIcon: {
    color: colors.primaryOrange,
    fontSize: 35,
    fontWeight: "400",
  },

  videoIcon: {
    color: "#FFFFFF",
    fontSize: 28,
    marginBottom: 14,
  },

  videoTitle: {
    marginTop: 8,
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  videoName: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },

  videoHint: {
    marginTop: 5,
    color: "rgba(255,255,255,0.48)",
    fontSize: 10,
    textAlign: "center",
  },

  videoChange: {
    marginTop: 8,
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "700",
  },

  section: {
    marginTop: 22,
  },

  sectionHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 16,
  },

  label: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  sectionHint: {
    marginTop: 3,
    color: "rgba(255,255,255,0.48)",
    fontSize: 10,
  },

  caption: {
    minHeight: 90,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#171719",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    color: "#FFFFFF",
    fontSize: 13,
    textAlignVertical: "top",
  },

  counter: {
    alignSelf: "flex-end",
    marginTop: 4,
    color: "rgba(255,255,255,0.35)",
    fontSize: 9,
  },

  removeMusic: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "700",
  },

  musicState: {
    height: 125,
    alignItems: "center",
    justifyContent: "center",
  },

  musicList: {
    paddingTop: 10,
    paddingBottom: 4,
    gap: 10,
  },

  trackCard: {
    position: "relative",
    width: 105,
  },

  trackCardSelected: {
    opacity: 1,
  },

  trackArtwork: {
    width: 105,
    height: 105,
    borderRadius: 10,
    backgroundColor: "#202024",
  },

  trackArtworkFallback: {
    alignItems: "center",
    justifyContent: "center",
  },

  musicNote: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 25,
  },

  trackTitle: {
    marginTop: 6,
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },

  trackArtist: {
    marginTop: 2,
    color: "rgba(255,255,255,0.48)",
    fontSize: 9,
  },

  selectedBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryOrange,
  },

  selectedBadgeText: {
    color: "#0B0B0D",
    fontSize: 12,
    fontWeight: "900",
  },

  visibilityRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 9,
  },

  visibilityButton: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#171719",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },

  visibilityButtonSelected: {
    borderColor: colors.primaryOrange,
    backgroundColor: "rgba(255,130,60,0.10)",
  },

  visibilityText: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 10,
    fontWeight: "700",
  },

  visibilityTextSelected: {
    color: "#FFFFFF",
  },

  identityHint: {
    marginTop: 20,
    color: "rgba(255,255,255,0.46)",
    fontSize: 10,
    textAlign: "center",
  },

  error: {
    marginTop: 12,
    color: "#FF6B6B",
    fontSize: 11,
    textAlign: "center",
  },

  inlineError: {
    marginTop: 10,
    color: "#FF6B6B",
    fontSize: 10,
  },

  postButton: {
    height: 46,
    marginTop: 18,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryOrange,
  },

  postButtonDisabled: {
    opacity: 0.42,
  },

  postButtonText: {
    color: "#0B0B0D",
    fontSize: 12,
    fontWeight: "900",
  },

  moderationHint: {
    marginTop: 8,
    color: "rgba(255,255,255,0.36)",
    fontSize: 9,
    textAlign: "center",
  },

  pressed: {
    opacity: 0.72,
  },
});
