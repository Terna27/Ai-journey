import {useState} from "react";
import {TrackActionsModal} from "./TrackActionsModal";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { MusicTrack } from "../../types/music";
import { colors, radius, spacing } from "../../theme";
import { formatDisplayLabel } from "../../utils/displayLabels";
import { Artwork } from "./Artwork";

type Props = {
  track: MusicTrack;
  index?: number;
  showArtist?: boolean;
  onPress?: () => void;
  onMorePress?: () => void;
  onMenuClose?:()=>void;
  onRemoveFromPlaylist?:()=>void;
};

export function CatalogTrackRow({
  track,
  index,
  showArtist = true,
  onPress,
  onMorePress,onMenuClose,onRemoveFromPlaylist,
}: Props) {
  const [menuOpen,setMenuOpen]=useState(false);
  const moreAction = onMorePress ?? (()=>setMenuOpen(true));
  const trackNumber = track.track_number ?? index;

  return (
    <View style={styles.container}>
      {menuOpen&&<TrackActionsModal visible track={track} onRemoveFromPlaylist={onRemoveFromPlaylist} onClose={()=>{setMenuOpen(false);onMenuClose?.()}}/>}
      {trackNumber !== undefined ? (
        <View style={styles.trackNumber}>
          <Text style={styles.trackNumberText}>{trackNumber}</Text>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          onPress
            ? `Play ${track.song_title} by ${track.artist_name}`
            : `${track.song_title} by ${track.artist_name}`
        }
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [
          styles.main,
          pressed && onPress && styles.pressed,
        ]}
      >
        <Artwork
          uri={track.image_url}
          label={`${track.song_title} artwork`}
          size={52}
          radiusValue={radius.sm}
        />

        <View style={styles.copy}>
          <Text numberOfLines={1} style={styles.title}>
            {track.song_title}
          </Text>

          {showArtist ? (
            <Text numberOfLines={1} style={styles.artist}>
              {track.artist_name}
            </Text>
          ) : null}

          {track.genre ? (
            <Text numberOfLines={1} style={styles.meta}>
              {formatDisplayLabel(track.genre)}
            </Text>
          ) : null}
        </View>
      </Pressable>

      {moreAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`More options for ${track.song_title}`}
          hitSlop={8}
          onPress={moreAction}
          style={({ pressed }) => [
            styles.moreButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.moreText}>•••</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 0,
    borderBottomColor: "#E6BE55",
  },

  trackNumber: {
    width: 28,
    alignItems: "flex-start",
    justifyContent: "center",
  },

  trackNumberText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },

  main: {
    minHeight: 68,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },

  copy: {
    flex: 1,
    minWidth: 0,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "700",
  },

  artist: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 12,
  },

  meta: {
    marginTop: 2,
    color: colors.textMuted,
    fontSize: 10,
  },

  moreButton: {
    width: 42,
    minHeight: 52,
    alignItems: "flex-end",
    justifyContent: "center",
  },

  moreText: {
    color: colors.textSecondary,
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 1,
  },

  pressed: {
    opacity: 0.62,
  },
});
