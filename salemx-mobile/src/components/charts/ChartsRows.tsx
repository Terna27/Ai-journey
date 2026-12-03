import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";

import { Artwork } from "../music/Artwork";
import { colors, radius, spacing } from "../../theme";
import type { ChartArtistEntry, ChartSongEntry } from "../../types/charts";
import {
  buildChartRankAccessibilityLabel,
  formatListeningDuration,
  formatStreamCount,
  GOLD_CROWN_BORDER,
  GOLD_CROWN_COLOR,
  GOLD_CROWN_SURFACE,
  isNumberOneRank,
} from "../../utils/charts";

type RankBadgeProps = {
  rank: number;
};

export function ChartRankBadge({ rank }: RankBadgeProps) {
  const numberOne = isNumberOneRank(rank);

  if (numberOne) {
    return (
      <View
        accessible
        accessibilityLabel="Number one"
        style={[styles.rankCol, styles.numberOneBadge]}
      >
        <MaterialCommunityIcons
          name="crown"
          size={15}
          color={GOLD_CROWN_COLOR}
        />
        <Text style={styles.numberOneText}>1</Text>
      </View>
    );
  }

  return (
    <View style={styles.rankCol}>
      <Text style={styles.rankText}>{rank}</Text>
    </View>
  );
}

type ChartSongRowProps = {
  entry: ChartSongEntry;
  onPress: () => void;
  onMorePress?: () => void;
};

export function ChartSongRow({ entry, onPress, onMorePress }: ChartSongRowProps) {
  const numberOne = isNumberOneRank(entry.rank);
  const label = buildChartRankAccessibilityLabel(
    entry.rank,
    `${entry.track.song_title} by ${entry.track.artist_name}`,
    entry.stream_count,
    entry.total_listened_ms,
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        numberOne && styles.numberOneRow,
        pressed && styles.pressed,
      ]}
    >
      <ChartRankBadge rank={entry.rank} />

      <Artwork
        uri={entry.track.image_url}
        label={`${entry.track.song_title} artwork`}
        size={48}
        radiusValue={radius.sm}
      />

      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.title}>
          {entry.track.song_title}
        </Text>
        <Text numberOfLines={1} style={styles.subtitle}>
          {entry.track.artist_name}
        </Text>
        <Text numberOfLines={1} style={styles.metrics}>
          {formatStreamCount(entry.stream_count)} ·{" "}
          {formatListeningDuration(entry.total_listened_ms)}
        </Text>
      </View>

      <View style={styles.playAction}>
        <Ionicons name="play" size={14} color={colors.accentTurquoise} />
      </View>

      {onMorePress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`More options for ${entry.track.song_title}`}
          hitSlop={8}
          onPress={(event) => {
            event.stopPropagation?.();
            onMorePress();
          }}
          style={({ pressed }) => [styles.moreAction, pressed && styles.pressed]}
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

type ChartArtistRowProps = {
  entry: ChartArtistEntry;
  onPress: () => void;
};

export function ChartArtistRow({ entry, onPress }: ChartArtistRowProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const numberOne = isNumberOneRank(entry.rank);
  const initial = entry.artist.name.trim().charAt(0).toUpperCase() || "A";
  const label = buildChartRankAccessibilityLabel(
    entry.rank,
    entry.artist.name,
    entry.stream_count,
    entry.total_listened_ms,
  );

  useEffect(() => {
    setImageFailed(false);
  }, [entry.artist.profile_image_url]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        numberOne && styles.numberOneRow,
        pressed && styles.pressed,
      ]}
    >
      <ChartRankBadge rank={entry.rank} />

      <View
        style={[
          styles.artistAvatarWrap,
          numberOne && styles.artistAvatarGoldRing,
        ]}
      >
        {entry.artist.profile_image_url && !imageFailed ? (
          <Image
            accessibilityLabel={`${entry.artist.name} artwork`}
            source={{ uri: entry.artist.profile_image_url }}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
            style={styles.artistAvatar}
          />
        ) : (
          <View style={[styles.artistAvatar, styles.artistAvatarFallback]}>
            <Text style={styles.artistAvatarInitial}>{initial}</Text>
          </View>
        )}
      </View>

      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.title}>
          {entry.artist.name}
        </Text>
        <Text numberOfLines={1} style={styles.metrics}>
          {formatStreamCount(entry.stream_count)} ·{" "}
          {formatListeningDuration(entry.total_listened_ms)}
        </Text>
      </View>

      <Ionicons
        name="chevron-forward"
        size={18}
        color={colors.textSecondary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.cardGraphiteSubtle,
  },

  numberOneRow: {
    backgroundColor: colors.cardGraphiteElevated,
    borderWidth: 1,
    borderColor: GOLD_CROWN_BORDER,
  },

  rankCol: {
    width: 34,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },

  numberOneBadge: {
    backgroundColor: GOLD_CROWN_SURFACE,
    borderWidth: 1,
    borderColor: GOLD_CROWN_BORDER,
    paddingVertical: 3,
    gap: 1,
  },

  numberOneText: {
    color: GOLD_CROWN_COLOR,
    fontSize: 10,
    fontWeight: "900",
    lineHeight: 11,
  },

  rankText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: "800",
  },

  artistAvatarWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.accentTurquoise,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
  },

  artistAvatarGoldRing: {
    borderColor: GOLD_CROWN_COLOR,
  },

  artistAvatar: {
    width: "100%",
    height: "100%",
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceElevated,
  },

  artistAvatarFallback: {
    alignItems: "center",
    justifyContent: "center",
  },

  artistAvatarInitial: {
    color: colors.accentTurquoise,
    fontSize: 16,
    fontWeight: "900",
  },

  copy: {
    flex: 1,
    minWidth: 0,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: -0.2,
  },

  subtitle: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 12,
  },

  metrics: {
    marginTop: 2,
    color: colors.accentCyan,
    fontSize: 11,
    fontWeight: "700",
  },

  playAction: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.accentCyanMuted,
    alignItems: "center",
    justifyContent: "center",
  },

  moreAction: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },

  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.99 }],
  },
});
