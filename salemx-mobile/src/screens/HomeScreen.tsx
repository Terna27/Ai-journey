import { useFocusEffect, useNavigation } from "@react-navigation/native";

import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { useCallback, useEffect, useState } from "react";

import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { getDiscovery, getHeroArtists } from "../api/discovery";

import { getAPIErrorMessage } from "../api/errorMessages";

import { getListeningHistory } from "../api/playback";

import { getHomePromotions } from "../api/homePromotions";

import { getPodcastByID } from "../api/podcasts";

import { FeaturedArtistHero } from "../components/discovery/FeaturedArtistHero";

import { GenreVideoSection } from "../components/discovery/GenreVideoSection";

import { HomePromoVideo } from "../components/discovery/HomePromoVideo";

import { MoodFeatureCard } from "../components/discovery/MoodFeatureCard";

import { SectionHeader } from "../components/discovery/SectionHeader";

import { PlatformBrand } from "../components/layout/PlatformBrand";

import { Screen } from "../components/layout/Screen";

import { ArtistCard } from "../components/music/ArtistCard";

import { GenreCard } from "../components/music/GenreCard";

import { ReleaseCard } from "../components/music/ReleaseCard";

import { TrackCard } from "../components/music/TrackCard";

import {
  ErrorState,
  LoadingState,
  StaleDataNotice,
} from "../components/states";

import { useAuth } from "../context/AuthContext";

import { usePlayback } from "../context/PlaybackContext";

import { usePlayTrackQueue } from "../hooks/usePlayTrackQueue";

import type { RootStackParamList } from "../navigation/types";

import { usePlatformSettings } from "../context/PlatformSettingsContext";

import { colors, radius, spacing } from "../theme";

import type { DiscoveryHeroArtist } from "../types/artist";

import type { DiscoveryResult } from "../types/discovery";

import type { ListeningHistoryItem } from "../types/playback";

import type {
  HomePromotion,
  PublicHomePromotions,
} from "../types/homePromotion";

type DiscoveryState = "loading" | "ready" | "error";

const emptyDiscovery: DiscoveryResult = {
  trending_tracks: [],
  new_tracks: [],
  new_releases: [],
  popular_artists: [],
  genres: [],
};

const emptyPromotions: PublicHomePromotions = {
  after_new_music: [],
  after_new_releases: [],
};

function shuffleHeroArtists(
  artists: DiscoveryHeroArtist[],
  avoidFirstArtistID?: number,
) {
  const shuffled = artists
    .filter((artist) => Boolean(artist.hero_video_url?.trim()))
    .slice();

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));

    const current = shuffled[index];

    shuffled[index] = shuffled[randomIndex];

    shuffled[randomIndex] = current;
  }

  if (
    shuffled.length > 1 &&
    avoidFirstArtistID !== undefined &&
    shuffled[0]?.id === avoidFirstArtistID
  ) {
    const first = shuffled[0];

    shuffled[0] = shuffled[1];

    shuffled[1] = first;
  }

  return shuffled;
}

export function HomeScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { settings } = usePlatformSettings();

  const { user, status: authStatus } = useAuth();

  const { pause: pauseMusicForPromotion } = usePlayback();

  const playTrackQueue = usePlayTrackQueue();

  const [discoveryState, setDiscoveryState] =
    useState<DiscoveryState>("loading");

  const [discovery, setDiscovery] = useState<DiscoveryResult>(emptyDiscovery);

  const [heroArtists, setHeroArtists] = useState<DiscoveryHeroArtist[]>([]);

  const [featuredArtistIndex, setFeaturedArtistIndex] = useState(0);

  const [discoveryError, setDiscoveryError] = useState("");

  const [listeningHistory, setListeningHistory] = useState<
    ListeningHistoryItem[]
  >([]);

  const [homePromotions, setHomePromotions] =
    useState<PublicHomePromotions>(emptyPromotions);

  const loadHome = useCallback(async () => {
    setDiscoveryState("loading");
    setDiscoveryError("");

    const [discoveryResult, heroResult, promotionsResult] =
      await Promise.allSettled([
        getDiscovery(),
        getHeroArtists(),
        getHomePromotions(),
      ]);

    if (discoveryResult.status === "fulfilled") {
      setDiscovery(discoveryResult.value);

      setDiscoveryState("ready");
    } else {
      setDiscoveryState("error");

      setDiscoveryError(
        getAPIErrorMessage(discoveryResult.reason, {
          network:
            "Cannot load music right now. Check your connection and try again.",
          fallback: "Discovery could not be loaded.",
        }),
      );
    }

    if (heroResult.status === "fulfilled") {
      setFeaturedArtistIndex(0);

      setHeroArtists((current) => {
        const currentArtistID =
          current[featuredArtistIndex]?.id ?? current[0]?.id;

        return shuffleHeroArtists(heroResult.value.artists, currentArtistID);
      });
    }

    if (promotionsResult.status === "fulfilled") {
      setHomePromotions(promotionsResult.value);
    } else {
      /*
       * Promotions are optional content
       * and must never make Home fail.
       */
      setHomePromotions(emptyPromotions);
    }
  }, [featuredArtistIndex]);

  useEffect(() => {
    void loadHome();
    // Home discovery should load on mount.
    // Hero advancement must not trigger
    // another discovery request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadListeningHistory = useCallback(async () => {
    if (authStatus !== "authenticated") {
      setListeningHistory([]);
      return;
    }

    try {
      const history = await getListeningHistory({
        limit: 12,
        offset: 0,
      });

      setListeningHistory(history);
    } catch {
      // Personalized history must never
      // make the public discovery Home fail.
      setListeningHistory([]);
    }
  }, [authStatus]);

  useFocusEffect(
    useCallback(() => {
      void loadListeningHistory();
    }, [loadListeningHistory]),
  );

  const hasDiscovery =
    discovery.trending_tracks.length > 0 ||
    discovery.new_tracks.length > 0 ||
    discovery.new_releases.length > 0 ||
    discovery.popular_artists.length > 0 ||
    discovery.genres.length > 0;

  const featuredArtist = heroArtists[featuredArtistIndex] ?? heroArtists[0];

  const advanceFeaturedArtist = useCallback(() => {
    if (heroArtists.length <= 1) {
      setFeaturedArtistIndex(0);
      return;
    }

    if (featuredArtistIndex < heroArtists.length - 1) {
      setFeaturedArtistIndex((current) => current + 1);
      return;
    }

    const previousArtistID = heroArtists[featuredArtistIndex]?.id;

    setHeroArtists(shuffleHeroArtists(heroArtists, previousArtistID));

    setFeaturedArtistIndex(0);
  }, [featuredArtistIndex, heroArtists]);

  const firstName = user?.name?.trim().split(/\s+/)[0];

  const openPromotion = useCallback(
    async (promotion: HomePromotion) => {
      const targetURL = promotion.target_url?.trim();

      if (targetURL) {
        const artistMatch = targetURL.match(/^\/artists\/(\d+)\/?$/);
        const releaseMatch = targetURL.match(/^\/releases\/(\d+)\/?$/);
        const podcastMatch = targetURL.match(/^\/podcasts\/([^/?#]+)\/?$/);
        const liveMatch = targetURL.match(/^\/live\/([^/?#]+)\/?$/);

        if (artistMatch) {
          navigation.navigate("ArtistDetails", {
            artistID: Number(artistMatch[1]),
          });
          return;
        }

        if (releaseMatch) {
          navigation.navigate("ReleaseDetails", {
            releaseID: Number(releaseMatch[1]),
          });
          return;
        }

        if (podcastMatch) {
          navigation.navigate("PodcastDetails", {
            slug: decodeURIComponent(podcastMatch[1]),
          });
          return;
        }

        if (liveMatch) {
          navigation.navigate("LiveRoom", {
            sessionID: decodeURIComponent(liveMatch[1]),
          });
          return;
        }

        if (/^https?:\/\//i.test(targetURL)) {
          await Linking.openURL(targetURL);
          return;
        }
      }

      if (!promotion.target_id) return;

      if (promotion.target_type === "ARTIST") {
        navigation.navigate("ArtistDetails", {
          artistID: promotion.target_id,
        });
        return;
      }

      if (promotion.target_type === "RELEASE") {
        navigation.navigate("ReleaseDetails", {
          releaseID: promotion.target_id,
        });
        return;
      }

      if (
        promotion.target_type === "PODCAST" ||
        promotion.target_type === "PODCAST_EPISODE" ||
        promotion.content_type === "PODCAST" ||
        promotion.content_type === "UPCOMING_PODCAST" ||
        promotion.content_type === "LIVE_PODCAST"
      ) {
        try {
          const details = await getPodcastByID(promotion.target_id);
          navigation.navigate("PodcastDetails", {
            slug: details.podcast.slug,
          });
        } catch {
          navigation.navigate("Podcasts");
        }
      }
    },
    [navigation],
  );

  return (
    <Screen>
      <View style={styles.topBar}>
        <PlatformBrand />

        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {user?.name?.trim().charAt(0).toUpperCase() || "S"}
          </Text>
        </View>
      </View>

      <Text style={styles.greeting}>
        {firstName ? `Good to see you, ${firstName}.` : "Good to see you."}
      </Text>

      {featuredArtist ? (
        <FeaturedArtistHero
          key={featuredArtist.id}
          artist={featuredArtist}
          onPlaybackEnd={advanceFeaturedArtist}
          onPlaybackError={advanceFeaturedArtist}
          onPress={() => {
            navigation.navigate("ArtistDetails", {
              artistID: featuredArtist.id,
            });
          }}
        />
      ) : (
        <View style={styles.fallbackHero}>
          <View style={styles.heroGlow} />

          <Text style={styles.eyebrow}>
            {settings.platform_name.toUpperCase()}
          </Text>

          <Text style={styles.heroTitle}>
            Your sound.
            {"\n"}
            Your world.
          </Text>

          <Text style={styles.heroDescription}>
            Music, podcasts and live audio in one experience.
          </Text>
        </View>
      )}

      {discoveryState === "loading" && !hasDiscovery ? (
        <View style={styles.stateSpacing}>
          <LoadingState
            title="Loading your music"
            message={`Fetching the latest catalog from ${settings.platform_name}.`}
          />
        </View>
      ) : null}

      {discoveryState === "error" && !hasDiscovery ? (
        <View style={styles.stateSpacing}>
          <ErrorState
            title="Music is temporarily unavailable"
            message={discoveryError}
            onRetry={() => {
              void loadHome();
            }}
          />
        </View>
      ) : null}

      {listeningHistory.length > 0 ? (
        <>
          <SectionHeader
            title="Recently played"
            subtitle="Pick up from your listening history"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
          >
            {listeningHistory.map((item) => (
              <TrackCard
                key={item.music.id}
                track={item.music}
                onPress={() => {
                  if (authStatus !== "authenticated") {
                    navigation.navigate("LoginGate", {
                      message: "Sign in to play music on Salem-X.",
                    });
                    return;
                  }

                  playTrackQueue({
                    track: item.music,
                    queue: listeningHistory.map(
                      (historyItem) => historyItem.music,
                    ),
                    source: {
                      type: "home",
                      id: "recently-played",
                      title: "Recently played",
                    },
                  });
                }}
              />
            ))}
          </ScrollView>
        </>
      ) : null}

      {discovery.trending_tracks.length > 0 ? (
        <>
          <SectionHeader
            title="Trending now"
            subtitle="What listeners are playing"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
          >
            {discovery.trending_tracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                onPress={() => {
                  playTrackQueue({
                    track,
                    queue: discovery.trending_tracks,
                    source: {
                      type: "home",
                      id: "trending",
                      title: "Trending now",
                    },
                  });
                }}
              />
            ))}
          </ScrollView>
        </>
      ) : null}

      {discovery.new_tracks.length > 0 ? (
        <>
          <SectionHeader
            title="New music"
            subtitle="Fresh tracks from artists"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
          >
            {discovery.new_tracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                onPress={() => {
                  playTrackQueue({
                    track,
                    queue: discovery.new_tracks,
                    source: {
                      type: "home",
                      id: "new-music",
                      title: "New music",
                    },
                  });
                }}
              />
            ))}
          </ScrollView>
        </>
      ) : null}

      {homePromotions.after_new_music[0] ? (
        <HomePromoVideo
          promotion={homePromotions.after_new_music[0]}
          onPress={() => {
            void openPromotion(homePromotions.after_new_music[0]);
          }}
          onRequestAudiblePlayback={() => {
            pauseMusicForPromotion();
          }}
        />
      ) : null}

      {discovery.new_releases.length > 0 ? (
        <>
          <SectionHeader
            title="New releases"
            subtitle="Singles, EPs and albums"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
          >
            {discovery.new_releases.map((release) => (
              <ReleaseCard
                key={release.id}
                release={release}
                onPress={() => {
                  navigation.navigate("ReleaseDetails", {
                    releaseID: release.id,
                  });
                }}
              />
            ))}
          </ScrollView>
        </>
      ) : null}

      {homePromotions.after_new_releases[0] ? (
        <HomePromoVideo
          promotion={homePromotions.after_new_releases[0]}
          onPress={() => {
            void openPromotion(homePromotions.after_new_releases[0]);
          }}
          onRequestAudiblePlayback={() => {
            pauseMusicForPromotion();
          }}
        />
      ) : null}

      {discovery.popular_artists.length > 0 ? (
        <>
          <SectionHeader
            title="Popular artists"
            subtitle="Artists listeners are discovering"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
          >
            {discovery.popular_artists.map((artist) => (
              <ArtistCard
                key={artist.id}
                artist={artist}
                onPress={() => {
                  navigation.navigate("ArtistDetails", {
                    artistID: artist.id,
                  });
                }}
              />
            ))}
          </ScrollView>
        </>
      ) : null}

      {discovery.genres.length > 0 ? (
        <GenreVideoSection>
          {discovery.genres.map((genre) => (
            <GenreCard
              key={genre.name}
              genre={genre}
              onPress={() => {
                navigation.navigate("GenreBrowse", {
                  genre: genre.name,
                });
              }}
            />
          ))}
        </GenreVideoSection>
      ) : null}

      <MoodFeatureCard
        onPress={() => {
          navigation.navigate("Moods");
        }}
      />

      {discoveryState === "error" && hasDiscovery ? (
        <View style={styles.stateSpacing}>
          <StaleDataNotice
            message="Refresh failed. Showing the last loaded music."
            onRetry={() => {
              void loadHome();
            }}
          />
        </View>
      ) : null}

      {hasDiscovery ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh Home"
          onPress={() => {
            void loadHome();
          }}
          disabled={discoveryState === "loading"}
          style={({ pressed }) => [
            styles.refreshButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.refreshText}>
            {discoveryState === "loading" ? "Refreshing..." : "Refresh"}
          </Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  greeting: {
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
    color: colors.textSecondary,
    fontSize: 12,
  },

  avatar: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
  },

  avatarText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: "800",
  },

  fallbackHero: {
    position: "relative",
    overflow: "hidden",
    minHeight: 270,
    justifyContent: "flex-end",
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
  },

  heroGlow: {
    position: "absolute",
    top: -80,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: radius.pill,
    backgroundColor: "rgba(214,40,40,0.32)",
  },

  eyebrow: {
    marginBottom: spacing.sm,
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
  },

  heroTitle: {
    color: colors.textPrimary,
    fontSize: 34,
    fontWeight: "800",
    lineHeight: 38,
    letterSpacing: -1,
  },

  heroDescription: {
    maxWidth: 260,
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },

  stateSpacing: {
    marginTop: spacing.xxxl,
  },

  horizontalList: {
    gap: spacing.md,
    paddingRight: spacing.lg,
  },

  refreshButton: {
    alignSelf: "center",
    minHeight: 40,
    marginTop: spacing.xxxl,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSoft,
  },

  refreshText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: "700",
  },

  pressed: {
    opacity: 0.72,
  },
});
