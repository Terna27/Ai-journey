import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../context/AuthContext";

import type { RootStackParamList } from "../navigation/types";
import { colors, radius, spacing } from "../theme";
import { SCREEN_TOP_PADDING } from "../components/layout/screenSpacing";

const menuItems = [
  { symbol: "✦", title: "Premium", subtitle: "Plans and subscription management", route: "Premium" as const },
  {
    symbol: "↺",
    title: "Recents",
    subtitle: "Recently played music",
    route: "RecentlyPlayed" as const,
  },
  {
    symbol: "N",
    title: "News",
    subtitle: "Music and creator updates",
    route: null,
  },
  {
    symbol: "▶",
    title: "Reels",
    subtitle: "Short music videos",
    route: "Reels" as const,
  },
  {
    symbol: "+",
    title: "Create playlist",
    subtitle: "Build a new music collection",
    route: "Playlists" as const,
  },
  {
    symbol: "↺",
    title: "Podcast history",
    subtitle: "Resume your episodes",
    route: "PodcastHistory" as const,
  },
  {
    symbol: "⚙",
    title: "Settings & Privacy",
    subtitle: "Account, security and preferences",
    route: "Profile" as const,
  },
];

type MenuSheetProps = {
  visible: boolean;
  onClose: () => void;
};

export function MenuSheet({ visible, onClose }: MenuSheetProps) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const { signOut } = useAuth();

  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View style={styles.overlay}>
        <Pressable
          accessibilityLabel="Close menu"
          accessibilityRole="button"
          onPress={onClose}
          style={styles.backdrop}
        />
        <SafeAreaView edges={["top", "bottom", "right"]} style={styles.sheet}>
          <View style={styles.headingRow}>
            <View>
              <Text style={styles.eyebrow}>YOUR SPACE</Text>
              <Text style={styles.title}>Profile</Text>
            </View>
            <Pressable
              accessibilityLabel="Close menu"
              accessibilityRole="button"
              hitSlop={10}
              onPress={onClose}
              style={({ pressed }) => [
                styles.closeButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>
          <Text style={styles.subtitle}>
            Your activity, content and account options.
          </Text>
          <View style={styles.list}>
            {menuItems.map((item) => (
              <Pressable
                key={item.title}
                accessibilityRole="button"
                onPress={() => {
                  if (!item.route) {
                    return;
                  }

                  onClose();
                  navigation.navigate(item.route);
                }}
                style={({ pressed }) => [
                  styles.row,
                  !item.route && styles.rowDisabled,
                  pressed && item.route && styles.pressed,
                ]}
              >
                <View style={styles.iconBox}>
                  <Text style={styles.icon}>{item.symbol}</Text>
                </View>
                <View style={styles.copy}>
                  <Text style={styles.rowTitle}>{item.title}</Text>
                  <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
                </View>
                <Text style={styles.arrow}>›</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.logoutSection}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Log out"
              onPress={() => {
                onClose();

                void signOut();
              }}
              style={({ pressed }) => [
                styles.logoutButton,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.logoutIconBox}>
                <Text style={styles.logoutIcon}>↪</Text>
              </View>

              <View style={styles.copy}>
                <Text style={styles.logoutTitle}>Log out</Text>
                <Text style={styles.logoutSubtitle}>
                  Sign out of your Salem-X account
                </Text>
              </View>
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

// The tab navigator needs a component even though the tab press is intercepted
// and opens MenuSheet instead of navigating to a full-screen route.
export function MenuScreen() {
  return <View style={styles.placeholder} />;
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(0,0,0,0.62)",
  },
  sheet: {
    width: "82%",
    maxWidth: 380,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.background,
    borderLeftWidth: 0,
    borderLeftColor: "#E6BE55",
    elevation: 20,
  },
  headingRow: {
    marginTop: SCREEN_TOP_PADDING,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  closeText: { color: colors.textPrimary, fontSize: 28, lineHeight: 30 },
  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "900",
  },
  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 12,
  },
  list: { marginTop: spacing.lg, gap: 6 },
  row: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  iconBox: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "rgba(129,140,248,0.10)",
  },
  icon: { color: colors.primaryOrange, fontSize: 18, fontWeight: "900" },
  copy: { flex: 1 },
  rowTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  rowSubtitle: { marginTop: 3, color: colors.textMuted, fontSize: 10 },
  arrow: { color: colors.textMuted, fontSize: 24 },
  rowDisabled: {
    opacity: 0.48,
  },

  logoutSection: {
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 0,
    borderTopColor: "#E6BE55",
  },

  logoutButton: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },

  logoutIconBox: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "rgba(255,70,70,0.10)",
  },

  logoutIcon: {
    color: colors.error,
    fontSize: 18,
    fontWeight: "900",
  },

  logoutTitle: {
    color: colors.error,
    fontSize: 12,
    fontWeight: "800",
  },

  logoutSubtitle: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
  },

  pressed: { opacity: 0.7 },
  placeholder: { flex: 1, backgroundColor: colors.background },
});
