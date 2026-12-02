import { useCallback, useEffect, useRef, useState } from "react";

import { useNavigation } from "@react-navigation/native";

import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { getDiscovery } from "../api/discovery";

import { getAPIErrorMessage } from "../api/errorMessages";

import { searchCatalog } from "../api/search";

import { Screen } from "../components/layout/Screen";

import { HorizontalCarousel } from "../components/discovery/HorizontalCarousel";

import { MoodFeatureCard } from "../components/discovery/MoodFeatureCard";

import { ReleaseCard } from "../components/music/ReleaseCard";

import { TrackCard } from "../components/music/TrackCard";

import { EmptyState, ErrorState, LoadingState } from "../components/states";
import { formatDisplayLabel } from "../utils/displayLabels";

import { usePlayTrackQueue } from "../hooks/usePlayTrackQueue";

import { colors, radius, spacing } from "../theme";

import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  removeRecentSearch,
} from "../storage/recentSearches";

import type { RootStackParamList } from "../navigation/types";

import type { SearchArtist } from "../types/artist";

import type { DiscoveryResult } from "../types/discovery";

import type { MusicTrack } from "../types/music";

import type { SearchRelease } from "../types/release";

import type { SearchResult } from "../types/search";

type SearchState = "idle" | "searching" | "ready" | "error";

const MIN_QUERY_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 350;

const emptyDiscovery: DiscoveryResult = {
  trending_tracks: [],
  new_tracks: [],
  new_releases: [],
  popular_artists: [],
  genres: [],
};

function Artwork({ uri, label }: { uri?: string | null; label: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (!uri || failed) {
    return (
      <View style={[styles.resultArtwork, styles.artworkFallback]}>
        <Text style={styles.artworkFallbackText}>♪</Text>
      </View>
    );
  }

  return (
    <Image
      accessibilityLabel={label}
      source={{ uri }}
      resizeMode="cover"
      onError={() => {
        setFailed(true);
      }}
      style={styles.resultArtwork}
    />
  );
}

function ResultSectionHeader({
  title,
  count,
}: {
  title: string;
  count: number;
}) {
  return (
    <View style={styles.resultSectionHeader}>
      <Text style={styles.resultSectionTitle}>{title}</Text>

      <Text style={styles.resultCount}>{count}</Text>
    </View>
  );
}

function TrackResult({
  track,
  onPress,
}: {
  track: MusicTrack;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play ${track.song_title} by ${track.artist_name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.resultRow, pressed && styles.pressed]}
    >
      <Artwork uri={track.image_url} label={`${track.song_title} artwork`} />

      <View style={styles.resultCopy}>
        <Text numberOfLines={1} style={styles.resultTitle}>
          {track.song_title}
        </Text>

        <Text numberOfLines={1} style={styles.resultSubtitle}>
          {track.artist_name}
        </Text>

        {track.genre ? (
          <Text numberOfLines={1} style={styles.resultMeta}>
            {formatDisplayLabel(track.genre)}
          </Text>
        ) : null}
      </View>

      <Text style={styles.resultChevron}>›</Text>
    </Pressable>
  );
}

function ArtistResult({
  artist,
  onPress,
}: {
  artist: SearchArtist;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${artist.name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.resultRow, pressed && styles.pressed]}
    >
      {artist.profile_image_url ? (
        <Image
          accessibilityLabel={`${artist.name} profile`}
          source={{
            uri: artist.profile_image_url,
          }}
          resizeMode="cover"
          style={[styles.resultArtwork, styles.artistArtwork]}
        />
      ) : (
        <View
          style={[
            styles.resultArtwork,
            styles.artistArtwork,
            styles.artistFallback,
          ]}
        >
          <Text style={styles.artistFallbackText}>
            {artist.name.trim().charAt(0).toUpperCase() || "A"}
          </Text>
        </View>
      )}

      <View style={styles.resultCopy}>
        <Text numberOfLines={1} style={styles.resultTitle}>
          {artist.name}
        </Text>

        <Text style={styles.resultSubtitle}>Artist</Text>
      </View>

      <Text style={styles.resultChevron}>›</Text>
    </Pressable>
  );
}

function ReleaseResult({
  release,
  onPress,
}: {
  release: SearchRelease;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${release.title} by ${release.artist_name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.resultRow, pressed && styles.pressed]}
    >
      <Artwork uri={release.cover_image_url} label={`${release.title} cover`} />

      <View style={styles.resultCopy}>
        <Text numberOfLines={1} style={styles.resultTitle}>
          {release.title}
        </Text>

        <Text numberOfLines={1} style={styles.resultSubtitle}>
          {release.artist_name}
        </Text>

        <Text style={styles.resultMeta}>{release.release_type}</Text>
      </View>

      <Text style={styles.resultChevron}>›</Text>
    </Pressable>
  );
}

export function SearchScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const playTrackQueue = usePlayTrackQueue();

  const [query, setQuery] = useState("");

  const [discovery, setDiscovery] = useState<DiscoveryResult>(emptyDiscovery);

  const [searchState, setSearchState] = useState<SearchState>("idle");

  const [result, setResult] = useState<SearchResult | null>(null);

  const [errorMessage, setErrorMessage] = useState("");

  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const requestSequence = useRef(0);

  const searchAbortController = useRef<AbortController | null>(null);

  const loadDiscovery = useCallback(async () => {
    try {
      setDiscovery(await getDiscovery());
    } catch {
      // Discovery is supplementary.
      // Search itself remains available
      // if discovery cannot be loaded.
    }
  }, []);

  useEffect(() => {
    void loadDiscovery();
  }, [loadDiscovery]);

  useEffect(() => {
    let active = true;

    void getRecentSearches().then((searches) => {
      if (active) {
        setRecentSearches(searches);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      searchAbortController.current?.abort();
      searchAbortController.current = null;
      requestSequence.current += 1;
    };
  }, []);

  const performSearch = useCallback(async (searchQuery: string) => {
    const trimmedQuery = searchQuery.trim();

    if (trimmedQuery.length < MIN_QUERY_LENGTH) {
      searchAbortController.current?.abort();
      searchAbortController.current = null;
      requestSequence.current += 1;
      setSearchState("idle");
      setResult(null);
      setErrorMessage("");
      return;
    }

    searchAbortController.current?.abort();

    const controller = new AbortController();

    searchAbortController.current = controller;

    const requestID = ++requestSequence.current;

    setSearchState("searching");

    setErrorMessage("");

    try {
      const response = await searchCatalog(
        {
          q: trimmedQuery,
          type: "all",
          sort: "relevance",
          page: 1,
          limit: 20,
        },
        controller.signal,
      );

      if (requestID !== requestSequence.current) {
        return;
      }

      setResult(response);
      setSearchState("ready");

      const hasSearchResults =
        response.tracks.length > 0 ||
        response.artists.length > 0 ||
        response.releases.length > 0;

      if (hasSearchResults) {
        void addRecentSearch(trimmedQuery).then(setRecentSearches);
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof Error && error.name === "AbortError") ||
        requestID !== requestSequence.current
      ) {
        return;
      }

      setSearchState("error");

      setErrorMessage(
        getAPIErrorMessage(error, {
          network:
            "Cannot reach the music service. Check your connection and try again.",
          fallback: "Search failed.",
        }),
      );
    } finally {
      if (searchAbortController.current === controller) {
        searchAbortController.current = null;
      }
    }
  }, []);

  useEffect(() => {
    const trimmedQuery = query.trim();

    if (trimmedQuery.length < MIN_QUERY_LENGTH) {
      searchAbortController.current?.abort();
      searchAbortController.current = null;
      requestSequence.current += 1;
      setSearchState("idle");
      setResult(null);
      setErrorMessage("");
      return;
    }

    const timer = setTimeout(() => {
      void performSearch(trimmedQuery);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [query, performSearch]);

  const submitSearch = useCallback(() => {
    if (query.trim().length < MIN_QUERY_LENGTH) {
      return;
    }

    void performSearch(query);
  }, [query, performSearch]);

  const clearSearch = useCallback(() => {
    searchAbortController.current?.abort();
    searchAbortController.current = null;
    requestSequence.current += 1;
    setQuery("");
    setResult(null);
    setSearchState("idle");
    setErrorMessage("");
  }, []);

  const hasResults = Boolean(
    result &&
    (result.tracks.length > 0 ||
      result.artists.length > 0 ||
      result.releases.length > 0),
  );

  const totalResults = result
    ? result.pagination.track_total +
      result.pagination.artist_total +
      result.pagination.release_total
    : 0;

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>EXPLORE</Text>

        <Text style={styles.title}>Search</Text>

        <Text style={styles.subtitle}>
          Find music, artists and releases across the catalog.
        </Text>
      </View>

      <View
        style={[
          styles.searchBox,

          searchState === "searching" && styles.searchBoxActive,
        ]}
      >
        <Text style={styles.searchIcon}>⌕</Text>

        <TextInput
          accessibilityLabel="Search music catalog"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submitSearch}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="What do you want to hear?"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          selectionColor={colors.primaryOrange}
          returnKeyType="search"
        />

        {searchState === "searching" ? (
          <ActivityIndicator size="small" color={colors.primaryOrange} />
        ) : query.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={clearSearch}
            hitSlop={10}
          >
            <Text style={styles.clearText}>×</Text>
          </Pressable>
        ) : null}
      </View>

      {query.trim().length === 1 ? (
        <Text style={styles.searchHint}>
          Enter at least 2 characters to search.
        </Text>
      ) : null}

      {searchState === "searching" && !result ? (
        <View style={styles.stateSpacing}>
          <LoadingState
            title="Searching"
            message="Looking across tracks, artists and releases."
          />
        </View>
      ) : null}

      {searchState === "error" ? (
        <View style={styles.stateSpacing}>
          <ErrorState
            title="Search unavailable"
            message={errorMessage}
            onRetry={submitSearch}
          />
        </View>
      ) : null}

      {searchState === "ready" && result ? (
        <>
          {/* SALEMX_TOP_MATCHES_V1: compact suggestions from existing API results */}
          {(result.tracks.length > 0 ||
            result.artists.length > 0 ||
            result.releases.length > 0) &&
          result.query.trim().toLocaleLowerCase() === query.trim().toLocaleLowerCase() ? (
            <View style={styles.topMatchesSection}>
              <Text style={styles.topMatchesHeading}>Top matches</Text>
              <Text style={styles.topMatchesCaption}>
                Quick picks from tracks, artists and releases
              </Text>
              {result.tracks.slice(0, 2).map((track) => (
                <TrackResult
                  key={`top-track-${track.id}`}
                  track={track}
                  onPress={() => {
                    playTrackQueue({
                      track,
                      queue: result.tracks,
                      source: {
                        type: "search",
                        id: result.query.trim(),
                        title: `Search: ${result.query.trim()}`,
                      },
                    });
                  }}
                />
              ))}
              {result.artists.slice(0, 2).map((artist) => (
                <ArtistResult
                  key={`top-artist-${artist.id}`}
                  artist={artist}
                  onPress={() => {
                    navigation.navigate("ArtistDetails", { artistID: artist.id });
                  }}
                />
              ))}
              {result.releases.slice(0, 2).map((release) => (
                <ReleaseResult
                  key={`top-release-${release.id}`}
                  release={release}
                  onPress={() => {
                    navigation.navigate("ReleaseDetails", { releaseID: release.id });
                  }}
                />
              ))}
            </View>
          ) : null}

          <View style={styles.resultsSummary}>
            <View>
              <Text style={styles.resultsLabel}>RESULTS</Text>

              <Text numberOfLines={1} style={styles.resultsQuery}>
                “{result.query}”
              </Text>
            </View>

            <View style={styles.totalBadge}>
              <Text style={styles.totalBadgeText}>{totalResults}</Text>
            </View>
          </View>

          {!hasResults ? (
            <View style={styles.stateSpacing}>
              <EmptyState
                title="No results found"
                message="Try another artist, track, release or genre."
                symbol="⌕"
              />
            </View>
          ) : null}

          {result.tracks.length > 0 ? (
            <View style={styles.resultSection}>
              <ResultSectionHeader
                title="Tracks"
                count={result.pagination.track_total}
              />

              {result.tracks.map((track) => (
                <TrackResult
                  key={track.id}
                  track={track}
                  onPress={() => {
                    playTrackQueue({
                      track,
                      queue: result.tracks,
                      source: {
                        type: "search",
                        id: query.trim(),
                        title: `Search: ${query.trim()}`,
                      },
                    });
                  }}
                />
              ))}

              {result.pagination.track_has_more ? (
                <Text style={styles.moreAvailable}>More tracks available</Text>
              ) : null}
            </View>
          ) : null}

          {result.artists.length > 0 ? (
            <View style={styles.resultSection}>
              <ResultSectionHeader
                title="Artists"
                count={result.pagination.artist_total}
              />

              {result.artists.map((artist) => (
                <ArtistResult
                  key={artist.id}
                  artist={artist}
                  onPress={() => {
                    navigation.navigate("ArtistDetails", {
                      artistID: artist.id,
                    });
                  }}
                />
              ))}

              {result.pagination.artist_has_more ? (
                <Text style={styles.moreAvailable}>More artists available</Text>
              ) : null}
            </View>
          ) : null}

          {result.releases.length > 0 ? (
            <View style={styles.resultSection}>
              <ResultSectionHeader
                title="Releases"
                count={result.pagination.release_total}
              />

              {result.releases.map((release) => (
                <ReleaseResult
                  key={release.id}
                  release={release}
                  onPress={() => {
                    navigation.navigate("ReleaseDetails", {
                      releaseID: release.id,
                    });
                  }}
                />
              ))}

              {result.pagination.release_has_more ? (
                <Text style={styles.moreAvailable}>
                  More releases available
                </Text>
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}

      {query.trim().length === 0 ? (
        <View style={styles.discoverySections}>
          {discovery.trending_tracks.length > 0 ? (
            <View>
              <Text style={styles.sectionTitle}>Trending now</Text>

              <HorizontalCarousel contentContainerStyle={styles.carouselContent}>
                {(cardWidth) =>
                  discovery.trending_tracks.map((track) => (
                    <TrackCard
                      key={track.id}
                      track={track}
                      width={cardWidth}
                      onPress={() => {
                        playTrackQueue({
                          track,
                          queue: discovery.trending_tracks,
                          source: {
                            type: "search",
                            id: "trending",
                            title: "Trending now",
                          },
                        });
                      }}
                    />
                  ))
                }
              </HorizontalCarousel>
            </View>
          ) : null}

          {discovery.new_releases.length > 0 ? (
            <View>
              <Text style={styles.sectionTitle}>New releases</Text>

              <HorizontalCarousel contentContainerStyle={styles.carouselContent}>
                {(cardWidth) =>
                  discovery.new_releases.map((release) => (
                    <ReleaseCard
                      key={release.id}
                      release={release}
                      width={cardWidth}
                      onPress={() => {
                        navigation.navigate("ReleaseDetails", {
                          releaseID: release.id,
                        });
                      }}
                    />
                  ))
                }
              </HorizontalCarousel>
            </View>
          ) : null}

          <MoodFeatureCard
            onPress={() => {
              navigation.navigate("Moods");
            }}
          />
        </View>
      ) : null}

      {query.trim().length === 0 && recentSearches.length > 0 ? (
        <View style={styles.recentSearchSection}>
          <View style={styles.recentSearchHeader}>
            <Text style={styles.sectionTitle}>Recent searches</Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear recent searches"
              onPress={() => {
                setRecentSearches([]);

                void clearRecentSearches();
              }}
            >
              <Text style={styles.clearAction}>Clear all</Text>
            </Pressable>
          </View>

          <View style={styles.recentSearchList}>
            {recentSearches.map((recentQuery) => (
              <View
                key={recentQuery.toLocaleLowerCase()}
                style={styles.recentSearchRow}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Search again for ${recentQuery}`}
                  onPress={() => {
                    setQuery(recentQuery);
                  }}
                  style={({ pressed }) => [
                    styles.recentSearchMain,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.recentSearchIcon}>↻</Text>

                  <Text numberOfLines={1} style={styles.recentSearchText}>
                    {recentQuery}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${recentQuery} from recent searches`}
                  hitSlop={8}
                  onPress={() => {
                    setRecentSearches((current) =>
                      current.filter(
                        (item) =>
                          item.toLocaleLowerCase() !==
                          recentQuery.toLocaleLowerCase(),
                      ),
                    );

                    void removeRecentSearch(recentQuery).then(
                      setRecentSearches,
                    );
                  }}
                  style={({ pressed }) => [
                    styles.recentSearchRemove,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.recentSearchRemoveText}>×</Text>
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: spacing.xl,
  },

  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.4,
  },

  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: -0.8,
  },

  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
  },

  searchBox: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },

  searchBoxActive: {
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  searchIcon: {
    color: colors.textMuted,
    fontSize: 22,
  },

  input: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 13,
  },

  clearText: {
    color: colors.textSecondary,
    fontSize: 24,
    lineHeight: 26,
  },

  searchHint: {
    marginTop: spacing.sm,
    color: colors.textMuted,
    fontSize: 10,
  },

  recentSearchSection: {
    marginTop: spacing.xxxl,
  },

  discoverySections: {
    gap: spacing.xxxl,
    marginTop: spacing.xxxl,
  },

  carouselContent: {
    paddingTop: spacing.md,
  },

  recentSearchHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },

  recentSearchList: {
    overflow: "hidden",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },

  recentSearchRow: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 0,
    borderBottomColor: "#E6BE55",
  },

  recentSearchMain: {
    minHeight: 50,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingLeft: spacing.md,
  },

  recentSearchIcon: {
    color: colors.textMuted,
    fontSize: 16,
  },

  recentSearchText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: "600",
  },

  recentSearchRemove: {
    minWidth: 48,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
  },

  recentSearchRemoveText: {
    color: colors.textMuted,
    fontSize: 22,
    lineHeight: 24,
  },

  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: "800",
  },

  clearAction: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "800",
  },

  stateSpacing: {
    marginTop: spacing.xxxl,
  },

  topMatchesSection: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },

  topMatchesHeading: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: "800",
  },

  topMatchesCaption: {
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    color: colors.textSecondary,
    fontSize: 11,
  },

  resultsSummary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    marginTop: spacing.xxxl,
    paddingBottom: spacing.md,
    borderBottomWidth: 0,
    borderBottomColor: "#E6BE55",
  },

  resultsLabel: {
    color: colors.primaryOrange,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
  },

  resultsQuery: {
    maxWidth: 260,
    marginTop: 3,
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: "800",
  },

  totalBadge: {
    minWidth: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceElevated,
  },

  totalBadgeText: {
    color: colors.primaryOrange,
    fontSize: 11,
    fontWeight: "900",
  },

  resultSection: {
    marginTop: spacing.xxxl,
  },

  resultSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },

  resultSectionTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: "800",
  },

  resultCount: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "700",
  },

  resultRow: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 0,
    borderBottomColor: "#E6BE55",
  },

  resultArtwork: {
    width: 58,
    height: 58,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
  },

  artworkFallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  artworkFallbackText: {
    color: colors.primaryOrange,
    fontSize: 20,
    fontWeight: "800",
  },

  artistArtwork: {
    borderRadius: radius.pill,
  },

  artistFallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  artistFallbackText: {
    color: colors.primaryOrange,
    fontSize: 18,
    fontWeight: "900",
  },

  resultCopy: {
    flex: 1,
    minWidth: 0,
  },

  resultTitle: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
  },

  resultSubtitle: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 10,
  },

  resultMeta: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
    textTransform: "capitalize",
  },

  resultChevron: {
    color: colors.textMuted,
    fontSize: 24,
    fontWeight: "300",
  },

  moreAvailable: {
    marginTop: spacing.sm,
    color: colors.textMuted,
    fontSize: 9,
    textAlign: "right",
  },

  pressed: {
    opacity: 0.72,
  },
});
