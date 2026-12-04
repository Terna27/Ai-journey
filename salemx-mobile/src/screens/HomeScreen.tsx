import { useFocusEffect, useNavigation } from "@react-navigation/native";

import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  AccessibilityInfo,
  Animated,
  Easing,
  Linking,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getDiscovery, getHeroArtists } from "../api/discovery";
import { getCharts } from "../api/charts";

import { getAPIErrorMessage } from "../api/errorMessages";

import { getListeningHistory } from "../api/playback";

import { usePremium } from "../context/PremiumContext";
import { getHomePromotions } from "../api/homePromotions";

import { HomePodcastSpotlight } from "../components/podcast/HomePodcastSpotlight";
import { getPodcastByID } from "../api/podcasts";

import { FeaturedArtistHero } from "../components/discovery/FeaturedArtistHero";

import { AudiusDiscoverySection } from "../components/discovery/AudiusDiscoverySection";
import { GenreVideoSection } from "../components/discovery/GenreVideoSection";

import { HomePromoVideo } from "../components/discovery/HomePromoVideo";
import { MusicFeedAdBanner } from "../components/discovery/MusicFeedAdBanner";
import { fetchAdDelivery } from "../api/ads";
import type { AdDeliveryItem } from "../types/ads";

import { MoodFeatureCard } from "../components/discovery/MoodFeatureCard";

import { SectionHeader } from "../components/discovery/SectionHeader";

import { HorizontalCarousel } from "../components/discovery/HorizontalCarousel";

import { FeaturedMusicCard } from "../components/discovery/FeaturedMusicCard";

import { PlatformBrand } from "../components/layout/PlatformBrand";
import { SCREEN_TOP_PADDING } from "../components/layout/screenSpacing";
import {
  computeDampedPullOffset,
  computePullProgress,
  HOME_PULL_MAX_OFFSET,
  HOME_PULL_THRESHOLD,
  HOME_REFRESH_SUCCESS_FADE_FROM,
  shouldCapturePullGesture,
  shouldTriggerPullRefresh,
} from "../utils/homePullToRefresh";

import { ArtistCard } from "../components/music/ArtistCard";

import { GenreCard } from "../components/music/GenreCard";

import { HomeCollectionCards } from "../components/discovery/HomeCollectionCards";
import { PersonalHomeCards } from "../components/discovery/PersonalHomeCards";
import { SalemXChartsHomeSection } from "../components/charts/SalemXChartsHomeSection";

import { TrackCard } from "../components/music/TrackCard";
import { TrackActionsModal } from "../components/music/TrackActionsModal";
import type { MusicTrack } from "../types/music";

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

import { colors, radius, shadows, spacing } from "../theme";

import type { DiscoveryHeroArtist } from "../types/artist";

import type { DiscoveryResult } from "../types/discovery";
import type { ChartsResult } from "../types/charts";
import { normalizeChartsResult } from "../utils/charts";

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

type HomeScreenProps = {
  onOpenProfileMenu?: () => void;
};

export function HomeScreen({ onOpenProfileMenu }: HomeScreenProps) {
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { settings } = usePlatformSettings();

  const { user, status: authStatus } = useAuth();

  const { pause: pauseMusicForPromotion } = usePlayback();

  const playTrackQueue = usePlayTrackQueue();

  const homeSwipeResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: () => false,

      onMoveShouldSetPanResponderCapture: (_, gesture) => {
        const horizontal = Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.35;

        /*
         * Do not interfere with normal taps or short horizontal
         * movements in music carousels. Only capture a deliberate
         * swipe toward Reels.
         */
        return horizontal && gesture.dx < -90;
      },

      onPanResponderRelease: (_, gesture) => {
        const horizontal = Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.35;

        if (
          horizontal &&
          gesture.dx < -90 &&
          (gesture.vx < -0.25 || Math.abs(gesture.dx) > 130)
        ) {
          navigation.navigate("Reels");
        }
      },

      onPanResponderTerminate: () => {
        // Another native gesture won ownership; leave Home unchanged.
      },
    }),
  ).current;

  const [discoveryState, setDiscoveryState] =
    useState<DiscoveryState>("loading");

  const [discovery, setDiscovery] = useState<DiscoveryResult>(emptyDiscovery);

  const [heroArtists, setHeroArtists] = useState<DiscoveryHeroArtist[]>([]);

  const [featuredArtistIndex, setFeaturedArtistIndex] = useState(0);

  const [discoveryError, setDiscoveryError] = useState("");

  const [listeningHistory, setListeningHistory] = useState<
    ListeningHistoryItem[]
  >([]);

  const {active: premiumActive} = usePremium();
  const [allHomePromotions, setHomePromotions] =
    useState<PublicHomePromotions>(emptyPromotions);
  const homePromotions = premiumActive ? {after_new_music: allHomePromotions.after_new_music.filter(item => !item.content_type.endsWith("_AD")),after_new_releases: allHomePromotions.after_new_releases.filter(item => !item.content_type.endsWith("_AD"))} : allHomePromotions;

  const [adBanner, setAdBanner] = useState<AdDeliveryItem | null>(null);
  const [charts, setCharts] = useState<ChartsResult | null>(null);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [chartsError, setChartsError] = useState("");
  const [menuTrack, setMenuTrack] = useState<MusicTrack | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [thresholdReached, setThresholdReached] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const loadInFlightRef = useRef(false);
  const isRefreshingRef = useRef(false);
  const thresholdReachedRef = useRef(false);
  const mountedRef = useRef(true);
  const reducedMotionRef = useRef(false);
  const scrollOffsetYRef = useRef(0);
  const pullStartDyRef = useRef(0);
  const pullOffsetRef = useRef(0);
  const pullTranslateY = useRef(new Animated.Value(0)).current;
  const indicatorOpacity = useRef(new Animated.Value(0)).current;
  const indicatorOffsetY = useRef(new Animated.Value(-18)).current;
  const spinProgress = useRef(new Animated.Value(0)).current;
  const spinLoopRef = useRef<Animated.CompositeAnimation | null>(null);
  const contentFadeOpacity = useRef(new Animated.Value(1)).current;

  reducedMotionRef.current = reducedMotion;

  const stopSpinLoop = useCallback(() => {
    spinLoopRef.current?.stop();
    spinLoopRef.current = null;
    spinProgress.stopAnimation();
    spinProgress.setValue(0);
  }, [spinProgress]);

  const startSpinLoop = useCallback(() => {
    stopSpinLoop();
    if (reducedMotionRef.current) {
      return;
    }

    const loop = Animated.loop(
      Animated.timing(spinProgress, {
        toValue: 1,
        duration: 720,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    spinLoopRef.current = loop;
    loop.start();
  }, [spinProgress, stopSpinLoop]);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReducedMotion(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (enabled) => {
        if (active) {
          setReducedMotion(enabled);
        }
      },
    );

    return () => {
      active = false;
      mountedRef.current = false;
      subscription.remove();
      stopSpinLoop();
      pullTranslateY.stopAnimation();
      indicatorOpacity.stopAnimation();
      indicatorOffsetY.stopAnimation();
      contentFadeOpacity.stopAnimation();
    };
  }, [
    contentFadeOpacity,
    indicatorOffsetY,
    indicatorOpacity,
    pullTranslateY,
    stopSpinLoop,
  ]);

  const easePageBackToOrigin = useCallback(() => {
    pullOffsetRef.current = 0;
    pullTranslateY.stopAnimation();

    if (reducedMotionRef.current) {
      pullTranslateY.setValue(0);
      return;
    }

    Animated.timing(pullTranslateY, {
      toValue: 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [pullTranslateY]);

  const resetShortPull = useCallback(() => {
    pullOffsetRef.current = 0;
    thresholdReachedRef.current = false;
    setThresholdReached(false);
    pullTranslateY.stopAnimation();
    indicatorOpacity.stopAnimation();
    indicatorOffsetY.stopAnimation();

    if (reducedMotionRef.current) {
      pullTranslateY.setValue(0);
      indicatorOpacity.setValue(0);
      indicatorOffsetY.setValue(-18);
      return;
    }

    Animated.parallel([
      Animated.timing(pullTranslateY, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(indicatorOpacity, {
        toValue: 0,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(indicatorOffsetY, {
        toValue: -18,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [indicatorOffsetY, indicatorOpacity, pullTranslateY]);

  const loadHome = useCallback(
    async (options?: { preserveContentState?: boolean }): Promise<boolean> => {
      if (loadInFlightRef.current) {
        return false;
      }

      loadInFlightRef.current = true;
      const preserveContentState = options?.preserveContentState ?? false;

      if (!preserveContentState) {
        setDiscoveryState("loading");
        setChartsLoading(true);
      }
      setDiscoveryError("");
      setChartsError("");

      try {
        const [
          discoveryResult,
          heroResult,
          promotionsResult,
          adsResult,
          chartsResult,
        ] = await Promise.allSettled([
          getDiscovery(),
          getHeroArtists(),
          getHomePromotions(),
          fetchAdDelivery("music_feed_banner", 1),
          getCharts({ limit: 5 }),
        ]);

        const discoverySucceeded = discoveryResult.status === "fulfilled";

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

        if (adsResult.status === "fulfilled" && adsResult.value.length > 0) {
          const candidate = adsResult.value[0];
          // Guarantee: strictly image format only.
          if (candidate.media_type === "image") {
            setAdBanner(candidate);
          } else {
            setAdBanner(null);
          }
        } else {
          setAdBanner(null);
        }

        if (chartsResult.status === "fulfilled") {
          setCharts(normalizeChartsResult(chartsResult.value));
          setChartsError("");
        } else {
          setChartsError(
            getAPIErrorMessage(chartsResult.reason, {
              network:
                "Cannot load Salem-X Charts right now. Check your connection and try again.",
              fallback: "Salem-X Charts could not be loaded.",
            }),
          );
        }
        setChartsLoading(false);

        return discoverySucceeded;
      } finally {
        loadInFlightRef.current = false;
      }
    },
    [featuredArtistIndex],
  );

  const handleRefresh = useCallback(async () => {
    if (loadInFlightRef.current || isRefreshingRef.current) {
      return;
    }

    isRefreshingRef.current = true;
    setIsRefreshing(true);
    indicatorOpacity.stopAnimation();
    indicatorOpacity.setValue(1);
    indicatorOffsetY.stopAnimation();
    if (reducedMotionRef.current) {
      indicatorOffsetY.setValue(6);
    } else {
      Animated.timing(indicatorOffsetY, {
        toValue: 6,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
    startSpinLoop();

    let succeeded = false;

    try {
      succeeded = await loadHome({ preserveContentState: true });
    } finally {
      isRefreshingRef.current = false;
      stopSpinLoop();
      if (mountedRef.current) {
        setIsRefreshing(false);
        thresholdReachedRef.current = false;
        setThresholdReached(false);

        if (reducedMotionRef.current || !succeeded) {
          indicatorOpacity.stopAnimation();
          indicatorOpacity.setValue(0);
          indicatorOffsetY.stopAnimation();
          indicatorOffsetY.setValue(-18);
          contentFadeOpacity.setValue(1);
        } else {
          contentFadeOpacity.setValue(HOME_REFRESH_SUCCESS_FADE_FROM);
          Animated.parallel([
            Animated.timing(indicatorOpacity, {
              toValue: 0,
              duration: 220,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(contentFadeOpacity, {
              toValue: 1,
              duration: 240,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ]).start(({ finished }) => {
            if (finished && mountedRef.current && !isRefreshingRef.current) {
              indicatorOffsetY.setValue(-18);
            }
          });
        }
      }
    }
  }, [
    contentFadeOpacity,
    indicatorOffsetY,
    indicatorOpacity,
    loadHome,
    startSpinLoop,
    stopSpinLoop,
  ]);

  const handleRefreshRef = useRef(handleRefresh);
  handleRefreshRef.current = handleRefresh;

  const pullPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: () => false,

      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        shouldCapturePullGesture({
          scrollOffsetY: scrollOffsetYRef.current,
          dx: gesture.dx,
          dy: gesture.dy,
          isRefreshing: isRefreshingRef.current || loadInFlightRef.current,
        }),

      onPanResponderTerminationRequest: () => false,

      onPanResponderGrant: (_, gesture) => {
        pullStartDyRef.current = Math.max(0, gesture.dy);
        pullTranslateY.stopAnimation();
        indicatorOpacity.stopAnimation();
        indicatorOffsetY.stopAnimation();
      },

      onPanResponderMove: (_, gesture) => {
        const effectiveDy = Math.max(0, gesture.dy - pullStartDyRef.current);
        const damped = computeDampedPullOffset(effectiveDy);
        const progress = computePullProgress(damped);
        const reached = shouldTriggerPullRefresh({
          pullOffset: damped,
          isRefreshing: isRefreshingRef.current || loadInFlightRef.current,
        });

        pullOffsetRef.current = damped;
        pullTranslateY.setValue(damped);
        indicatorOpacity.setValue(progress);
        indicatorOffsetY.setValue(-18 + progress * 24);

        if (reached !== thresholdReachedRef.current) {
          thresholdReachedRef.current = reached;
          setThresholdReached(reached);
        }
      },

      onPanResponderRelease: () => {
        const triggerRefresh = shouldTriggerPullRefresh({
          pullOffset: pullOffsetRef.current,
          isRefreshing: isRefreshingRef.current || loadInFlightRef.current,
        });

        if (triggerRefresh) {
          easePageBackToOrigin();
          void handleRefreshRef.current();
          return;
        }

        resetShortPull();
      },

      onPanResponderTerminate: () => {
        if (!isRefreshingRef.current) {
          resetShortPull();
        }
      },
    }),
  ).current;

  const pullRotateProgress = pullTranslateY.interpolate({
    inputRange: [0, HOME_PULL_MAX_OFFSET],
    outputRange: [0, 0.75],
    extrapolate: "clamp",
  });

  const indicatorRotate = Animated.add(
    pullRotateProgress,
    spinProgress,
  ).interpolate({
    inputRange: [0, 1, 2],
    outputRange: ["0deg", "360deg", "720deg"],
  });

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
            mode: "listener",
            sessionID: decodeURIComponent(liveMatch[1]),
            episodeID: 0,
            episodeTitle: "Live podcast",
            podcastTitle: "Salem-X Live",
            sessionStatus: "LIVE",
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

  const indicatorActive = thresholdReached || isRefreshing;

  return (
    <View
      {...pullPanResponder.panHandlers}
      style={[styles.screenShell, { backgroundColor: colors.darkCharcoal }]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.statusBarSpacer,
          { height: insets.top, backgroundColor: colors.darkCharcoal },
        ]}
      />

      <View style={styles.contentViewport}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.refreshIndicatorWrap,
            {
              opacity: indicatorOpacity,
              transform: [{ translateY: indicatorOffsetY }],
            },
          ]}
        >
          <View
            style={[
              styles.refreshIndicatorCircle,
              indicatorActive && styles.refreshIndicatorCircleActive,
            ]}
          >
            <Animated.View
              style={{ transform: [{ rotate: indicatorRotate }] }}
            >
              <Ionicons
                name="refresh"
                size={18}
                color={
                  indicatorActive ? colors.accentTurquoise : colors.textSecondary
                }
              />
            </Animated.View>
          </View>
        </Animated.View>

        <Animated.View
          style={[
            styles.animatedPage,
            {
              transform: [{ translateY: pullTranslateY }],
              opacity: contentFadeOpacity,
            },
          ]}
        >
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={(event) => {
              scrollOffsetYRef.current = event.nativeEvent.contentOffset.y;
            }}
          >
            <View
              {...homeSwipeResponder.panHandlers}
              style={styles.homeSwipeSurface}
            >
        {/* A. HEADER SECTION */}
        <View style={styles.topBar}>
          <View style={styles.topBarSide}>
            <PlatformBrand showName={false} />
          </View>

          <View style={styles.homeTabs}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: true }}
              hitSlop={8}
              style={styles.homeTab}
            >
              <Text style={[styles.homeTabText, styles.homeTabTextActive]}>
                Music
              </Text>
              <View style={styles.homeTabIndicator} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: false }}
              accessibilityLabel="Open Reels"
              hitSlop={8}
              onPress={() => {
                navigation.navigate("Reels");
              }}
              style={({ pressed }) => [
                styles.homeTab,
                pressed && styles.homeTabPressed,
              ]}
            >
              <Text style={styles.homeTabText}>Reels</Text>
            </Pressable>
          </View>

          <View style={[styles.topBarSide, styles.topBarSideRight]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open profile menu"
              hitSlop={8}
              onPress={onOpenProfileMenu}
              style={({ pressed }) => [
                styles.avatar,
                pressed && styles.avatarPressed,
              ]}
            >
              <Text style={styles.avatarText}>
                {user?.name?.trim().charAt(0).toUpperCase() ||
                  user?.email?.trim().charAt(0).toUpperCase() ||
                  "S"}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* GREETING & PREMIUM STATUS ROW */}
        <View style={styles.greetingContainer}>
          <View style={styles.greetingTextCol}>
            <Text style={styles.greeting}>
              {firstName ? `Good to see you, ${firstName}.` : "Good to see you."}
            </Text>
            <Text style={styles.greetingSub}>
              Discover and stream premium sound.
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Premium subscriptions"
            onPress={() => navigation.navigate("Premium")}
            style={({ pressed }) => [
              styles.premiumPill,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.premiumPillText}>✦ Premium</Text>
          </Pressable>
        </View>

        {/* B. FEATURED MUSIC SECTION (Inspired by top card in reference screenshot) */}
        <FeaturedMusicCard
          featuredTrack={discovery.trending_tracks[0] || listeningHistory[0]?.music}
          queue={discovery.trending_tracks}
        />

        {/* FEATURED ARTIST VIDEO HERO */}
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

        {/* RECENTLY PLAYED SECTION */}
        {listeningHistory.length > 0 ? (
          <>
            <SectionHeader
              title="Recently played"
              subtitle="Pick up from your listening history"
              actionLabel="View all"
              onActionPress={() => navigation.navigate("RecentlyPlayed")}
            />

            <HorizontalCarousel>
              {(cardWidth) =>
                listeningHistory.map((item) => (
                  <TrackCard
                    key={item.music.id}
                    track={item.music}
                    width={cardWidth}
                    onMorePress={() => setMenuTrack(item.music)}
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
                ))
              }
            </HorizontalCarousel>
          </>
        ) : null}

        {/* HOME COLLECTIONS GRID */}
        <HomeCollectionCards
          onPlaylists={() => {
            if (authStatus !== "authenticated") {
              navigation.navigate("LoginGate", {
                message: "Sign in to see your playlists.",
              });
              return;
            }
            navigation.navigate("Playlists");
          }}
          onOpen={(collection) =>
            navigation.navigate("HomeCollection", { collection })
          }
          onLikedSongs={() => {
            if (authStatus !== "authenticated") {
              navigation.navigate("LoginGate", {
                message: "Sign in to see your liked songs.",
              });
              return;
            }
            navigation.navigate("LikedSongs");
          }}
        />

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

        {/* PERSONALIZED USER CARDS */}
        <PersonalHomeCards />

        <AudiusDiscoverySection />

        {/* SALEM-X CHARTS */}
        <SalemXChartsHomeSection
          charts={charts}
          loading={chartsLoading}
          error={chartsError}
          onRetry={() => {
            void loadHome({ preserveContentState: true });
          }}
          onSeeCharts={() => {
            navigation.navigate("Charts");
          }}
          onPlaySong={(entry, queueEntries) => {
            playTrackQueue({
              track: entry.track,
              queue: queueEntries.map((item) => item.track),
              source: {
                type: "home",
                id: "salemx-charts",
                title: "Salem-X Charts",
              },
            });
          }}
          onSongMorePress={(entry) => setMenuTrack(entry.track)}
          onOpenArtist={(entry) => {
            navigation.navigate("ArtistDetails", {
              artistID: entry.artist.id,
            });
          }}
        />

        {/* PODCASTS SPOTLIGHT */}
        <HomePodcastSpotlight />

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

        <MusicFeedAdBanner ad={adBanner} />

        {/* D. POPULAR ARTISTS SECTION */}
        {discovery.popular_artists.length > 0 ? (
          <>
            <SectionHeader
              title="Popular artists"
              subtitle="Artists listeners are discovering"
            />

            <HorizontalCarousel>
              {(cardWidth) =>
                discovery.popular_artists.map((artist) => (
                  <ArtistCard
                    key={artist.id}
                    artist={artist}
                    width={cardWidth}
                    onPress={() => {
                      navigation.navigate("ArtistDetails", {
                        artistID: artist.id,
                      });
                    }}
                  />
                ))
              }
            </HorizontalCarousel>
          </>
        ) : null}

        {/* GENRES & MOODS */}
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
            </View>
          </ScrollView>
        </Animated.View>
      </View>
      <TrackActionsModal
        visible={menuTrack !== null}
        track={menuTrack}
        onClose={() => setMenuTrack(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenShell: {
    flex: 1,
  },

  statusBarSpacer: {
    width: "100%",
  },

  contentViewport: {
    flex: 1,
    overflow: "hidden",
    position: "relative",
  },

  refreshIndicatorWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 20,
    elevation: 8,
  },

  refreshIndicatorCircle: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.cardGraphiteElevated,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    ...shadows.card,
  },

  refreshIndicatorCircleActive: {
    borderColor: colors.accentTurquoise,
  },

  animatedPage: {
    flex: 1,
  },

  scrollView: {
    flex: 1,
  },

  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: SCREEN_TOP_PADDING,
    paddingBottom: 120,
  },

  homeSwipeSurface: {
    flexGrow: 1,
  },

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

  homeTabs: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },

  homeTab: {
    minHeight: 40,
    paddingHorizontal: 6,
    paddingBottom: 4,
    alignItems: "center",
    justifyContent: "center",
  },

  homeTabText: {
    color: colors.textSecondary,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.3,
  },

  homeTabTextActive: {
    color: colors.textPrimary,
    fontWeight: "900",
  },

  homeTabIndicator: {
    position: "absolute",
    bottom: 0,
    width: 24,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.accentTurquoise,
  },

  homeTabPressed: {
    opacity: 0.68,
  },

  greetingContainer: {
    marginTop: spacing.md,
    marginBottom: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  greetingTextCol: {
    flex: 1,
    marginRight: spacing.sm,
  },

  greeting: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: -0.3,
  },

  greetingSub: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 11,
  },

  premiumPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.cardBorderTurquoise,
    alignItems: "center",
    justifyContent: "center",
    ...shadows.button,
  },

  premiumPillText: {
    color: colors.accentTurquoise,
    fontSize: 11,
    fontWeight: "800",
  },

  avatar: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: colors.accentTurquoise,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
    shadowColor: colors.accentTurquoise,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4,
  },

  avatarText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: "800",
  },

  avatarPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.96 }],
  },

  fallbackHero: {
    position: "relative",
    overflow: "hidden",
    minHeight: 250,
    justifyContent: "flex-end",
    padding: spacing.xl,
    borderWidth: 0,
    borderColor: "transparent",
    borderRadius: radius.card,
    backgroundColor: colors.cardGraphite,
    ...shadows.cardElevated,
    marginBottom: spacing.lg,
  },

  heroGlow: {
    position: "absolute",
    top: -80,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: radius.pill,
    backgroundColor: "rgba(0, 242, 254, 0.15)",
  },

  eyebrow: {
    marginBottom: spacing.sm,
    color: colors.accentTurquoise,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
  },

  heroTitle: {
    color: colors.textPrimary,
    fontSize: 32,
    fontWeight: "900",
    lineHeight: 36,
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
    marginTop: spacing.xl,
  },

  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.98 }],
  },
});
