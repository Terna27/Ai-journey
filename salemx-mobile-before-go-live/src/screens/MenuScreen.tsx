import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../context/AuthContext";
import type { RootStackParamList } from "../navigation/types";
import { colors, radius, spacing } from "../theme";

const menuItems = [
  {
    symbol: "◉",
    title: "Podcasts",
    subtitle: "Shows and episodes",
    route: "Podcasts" as const,
    auth: false,
  },
  {
    symbol: "+",
    title: "Create playlist",
    subtitle: "Build a new music collection",
    route: "Playlists" as const,
    auth: true,
  },
  {
    symbol: "↺",
    title: "Podcast history",
    subtitle: "Resume your episodes",
    route: "PodcastHistory" as const,
    auth: true,
  },
  {
    symbol: "○",
    title: "Profile and account",
    subtitle: "Your creator profile and settings",
    route: "Profile" as const,
    auth: false,
  },
];

type MenuSheetProps = {
  visible: boolean;
  onClose: () => void;
};

export function MenuSheet({ visible, onClose }: MenuSheetProps) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { status } = useAuth();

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
              <Text style={styles.eyebrow}>MORE</Text>
              <Text style={styles.title}>Menu</Text>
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
          <Text style={styles.subtitle}>Podcasts, creation tools and account options.</Text>
          <View style={styles.list}>
            {menuItems.map((item) => (
              <Pressable
                key={item.title}
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  if (item.auth && status !== "authenticated") {
                    navigation.navigate("LoginGate", {
                      message: `Sign in to access ${item.title.toLowerCase()}.`,
                    });
                    return;
                  }
                  navigation.navigate(item.route);
                }}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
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
    maxWidth: 360,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.background,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
    elevation: 20,
  },
  headingRow: {
    marginTop: spacing.lg,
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
    fontSize: 30,
    fontWeight: "900",
  },
  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 12,
  },
  list: { marginTop: spacing.xxl, gap: spacing.sm },
  row: {
    minHeight: 74,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  iconBox: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "rgba(255,94,58,0.10)",
  },
  icon: { color: colors.primaryOrange, fontSize: 18, fontWeight: "900" },
  copy: { flex: 1 },
  rowTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  rowSubtitle: { marginTop: 3, color: colors.textMuted, fontSize: 10 },
  arrow: { color: colors.textMuted, fontSize: 24 },
  pressed: { opacity: 0.7 },
  placeholder: { flex: 1, backgroundColor: colors.background },
});
