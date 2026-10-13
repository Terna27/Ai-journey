import { usePlayback } from "../../context/PlaybackContext";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import type { MusicTrack } from "../../types/music";

import type { TrackAction, TrackActionID } from "../../types/trackActions";

import { colors, radius, spacing } from "../../theme";

import { Artwork } from "./Artwork";

type Props = {
  visible: boolean;
  track: MusicTrack | null;
  actions: TrackAction[];
  busyAction?: TrackActionID | null;
  error?: string;
  onAction: (action: TrackAction, track: MusicTrack) => void;
  onClose: () => void;
};

export function TrackActionsModal({
  visible,
  track,
  actions,
  busyAction = null,
  error = "",
  onAction,
  onClose,
}: Props) {
  const playback = usePlayback();
  if (!track) {
    return null;
  }

  const busy = busyAction !== null;

  const handleClose = () => {
    if (!busy) {
      onClose();
    }
  };

  return (
    <Modal
      animationType="none"
      hardwareAccelerated
      onRequestClose={handleClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityLabel="Close track options"
          accessibilityRole="button"
          disabled={busy}
          onPress={handleClose}
          style={styles.backdrop}
        />

        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.trackHeader}>
            <Artwork
              uri={track.image_url}
              label={`${track.song_title} artwork`}
              size={56}
              radiusValue={radius.sm}
            />

            <View style={styles.trackCopy}>
              <Text numberOfLines={1} style={styles.trackTitle}>
                {track.song_title}
              </Text>

              <Text numberOfLines={1} style={styles.artistName}>
                {track.artist_name}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}

          {!playback.partyMode && Boolean(track.audio_url?.trim()) && <>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => {playback.enqueueTrack(track, true); onClose();}}><Text style={styles.actionText}>Play next</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => {playback.enqueueTrack(track); onClose();}}><Text style={styles.actionText}>Add to queue</Text></Pressable>
          </>}
          {actions.map((action) => {
            const actionBusy = busyAction === action.id;

            return (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                key={action.id}
                onPress={() => {
                  onAction(action, track);
                }}
                style={({ pressed }) => [
                  styles.action,
                  pressed && !busy && styles.pressed,
                  busy && styles.disabled,
                ]}
              >
                <Text
                  style={[
                    styles.actionText,
                    action.destructive && styles.destructiveText,
                  ]}
                >
                  {actionBusy ? "Working..." : action.label}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={handleClose}
            style={({ pressed }) => [
              styles.cancel,
              pressed && !busy && styles.pressed,
            ]}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },

  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.68)",
  },

  sheet: {
    backgroundColor: colors.surfaceElevated,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 0,
    borderBottomWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },

  handle: {
    alignSelf: "center",
    width: 42,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.borderStrong,
    marginBottom: spacing.lg,
  },

  trackHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },

  trackCopy: {
    flex: 1,
    minWidth: 0,
  },

  trackTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: "800",
  },

  artistName: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 13,
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },

  error: {
    marginBottom: spacing.sm,
    color: colors.error,
    fontSize: 12,
    lineHeight: 18,
  },

  action: {
    minHeight: 52,
    justifyContent: "center",
    borderBottomWidth: 0,
    borderBottomColor: "#E6BE55",
  },

  actionText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "600",
  },

  destructiveText: {
    color: colors.error,
  },

  cancel: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSoft,
  },

  cancelText: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: "700",
  },

  pressed: {
    opacity: 0.62,
  },

  disabled: {
    opacity: 0.55,
  },
});
