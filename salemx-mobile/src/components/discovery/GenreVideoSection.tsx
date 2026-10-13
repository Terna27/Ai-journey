import { Children, useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useEvent } from "expo";
import { VideoView, useVideoPlayer } from "expo-video";
import { useIsFocused } from "@react-navigation/native";

import { getPlatformGenreMedia } from "../../api/genreMedia";
import { colors, radius, spacing } from "../../theme";

type Props = {
  children: ReactNode;
};

export function GenreVideoSection({ children }: Props) {
  const { width: viewportWidth } = useWindowDimensions();
  const [gridWidth, setGridWidth] = useState(0);
  const columns = viewportWidth <= 760 ? 2 : viewportWidth <= 1100 ? 3 : 4;
  const gap = viewportWidth <= 480 ? 10 : viewportWidth <= 760 ? 12 : 14;
  const cardWidth = gridWidth > 0 ? Math.max(0, (gridWidth - gap * (columns - 1)) / columns) : undefined;
  const isFocused = useIsFocused();
  const [videoURL, setVideoURL] = useState<string | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const [showAllGenres, setShowAllGenres] = useState(false);
  const genreCards = Children.toArray(children);
  const visibleGenreCards = showAllGenres ? genreCards : genreCards.slice(0, 5);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const result = await getPlatformGenreMedia();

        if (active) {
          setVideoURL(result.video_url?.trim() || null);
          setVideoFailed(false);
        }
      } catch {
        if (active) {
          setVideoURL(null);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, []);

  const player = useVideoPlayer(videoURL, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  const { status } = useEvent(player, "statusChange", {
    status: player.status,
  });

  useEffect(() => {
    if (status === "error") {
      setVideoFailed(true);
    }
  }, [status]);

  useEffect(() => {
    if (!videoURL || videoFailed) {
      player.pause();
      return;
    }

    player.loop = true;
    player.muted = true;

    if (isFocused) {
      player.play();
    } else {
      player.pause();
    }
  }, [isFocused, player, videoFailed, videoURL]);

  return (
    <View style={styles.section}>
      <View style={styles.fallback} />

      {videoURL && !videoFailed ? (
        <VideoView
          player={player}
          nativeControls={false}
          contentFit="cover"
          surfaceType="textureView"
          allowsPictureInPicture={false}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      <View pointerEvents="none" style={styles.scrim} />

      <View style={styles.content}>
        <Text style={styles.eyebrow}>GENRES</Text>
        <Text style={styles.title}>Browse by genre</Text>
        <Text style={styles.subtitle}>Find your next sound</Text>

        <View style={[styles.grid, { gap }]}
          onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
          {visibleGenreCards.map((card, index) => (
            <View key={typeof card === "object" && card !== null && "key" in card ? card.key ?? index : index}
              style={{ width: cardWidth ?? "100%" }}>
              {card}
            </View>
          ))}
        </View>

        {genreCards.length > 5 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              showAllGenres ? "Show fewer genres" : "See more genres"
            }
            onPress={() => setShowAllGenres((current) => !current)}
            style={({ pressed }) => [
              styles.seeMoreButton,
              pressed && styles.seeMoreButtonPressed,
            ]}
          >
            <Text style={styles.seeMoreText}>
              {showAllGenres ? "See less" : "See more"}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    position: "relative",
    overflow: "hidden",
    marginTop: spacing.xxxl,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceElevated,
  },
  fallback: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.surfaceElevated,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(8,8,10,0.62)",
  },
  content: {
    padding: spacing.lg,
  },
  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  subtitle: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 10,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    justifyContent: "flex-start",
    marginTop: spacing.lg,
  },
  seeMoreButton: {
    alignSelf: "center",
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.pill,
    backgroundColor: "rgba(8,8,10,0.62)",
  },
  seeMoreButtonPressed: {
    opacity: 0.72,
  },
  seeMoreText: {
    color: colors.primaryOrange,
    fontSize: 12,
    fontWeight: "800",
  },
});
