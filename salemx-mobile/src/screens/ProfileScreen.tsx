import { useState } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { APIError } from "../api/errors";
import { PlatformBrand } from "../components/layout/PlatformBrand";
import { useScreenTopSpacing } from "../components/layout/Screen";
import { useAuth } from "../context/AuthContext";
import { usePlayback } from "../context/PlaybackContext";
import { colors, radius, spacing } from "../theme";
import type { RootStackParamList } from "../navigation/types";

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);

  if (parts.length === 0) {
    return "?";
  }

  return parts.map((part) => part[0]?.toUpperCase()).join("");
}

function getRoleLabel(role?: string) {
  if (!role) {
    return "Listener";
  }

  return role
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function ProfileScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const topPadding = useScreenTopSpacing();

  const { user, artist, refreshProfile, signOut } = useAuth();
  const { musicQuality, setMusicQuality } = usePlayback();

  const [refreshing, setRefreshing] = useState(false);

  const openReelsSocial = () => {if (user?.id) navigation.navigate("ReelSocialProfile", {userID: Number(user.id), name: user.name});};

  const [signingOut, setSigningOut] = useState(false);

  const [error, setError] = useState<string | null>(null);


  async function handleRefresh() {
    if (refreshing) {
      return;
    }

    setRefreshing(true);
    setError(null);

    try {
      await refreshProfile();
    } catch (caught) {
      if (caught instanceof APIError) {
        if (caught.code === "NETWORK_ERROR") {
          setError(
            "Unable to refresh your profile. Check your connection and try again.",
          );
        } else {
          setError(caught.message);
        }
      } else {
        setError("Unable to refresh your profile.");
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) {
      return;
    }

    setSigningOut(true);
    setError(null);

    try {
      await signOut();
    } catch {
      // AuthContext clears the local session
      // even if the backend cannot be reached.
    } finally {
      setSigningOut(false);
    }
  }

  if (!user) {
    return (
      <View style={styles.centered}>
        <PlatformBrand compact />
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Premium")} style={{minHeight:48,padding:12,backgroundColor:colors.nightshade,borderRadius:10,marginVertical:12}}><Text style={{color:colors.primaryOrange,fontWeight:"800"}}>✦ Premium · Plans and subscription</Text></Pressable>


        <Text style={styles.guestTitle}>Your Salem-X account</Text>

        <Text style={styles.guestText}>
          Sign in to play music, save songs, follow artists, create playlists
          and access your listening history.
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign in or create account"
          onPress={() => {
            navigation.navigate("LoginGate", {
              message: "Sign in to access your Salem-X account.",
            });
          }}
          style={({ pressed }) => [
            styles.guestButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.guestButtonText}>Sign in or create account</Text>
        </Pressable>
      </View>
    );
  }

  const displayName =
    artist?.name?.trim() || user.name.trim() || "Salem-X Listener";

  const avatarURL = artist?.profile_image_url?.trim() || null;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: topPadding }]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void handleRefresh();
          }}
          tintColor={colors.primaryOrange}
          colors={[colors.primaryOrange]}
          progressBackgroundColor={colors.surface}
        />
      }
    >
      <PlatformBrand compact />


        <Pressable accessibilityRole="button" onPress={openReelsSocial} style={{padding:14,backgroundColor:"#243047",borderRadius:12,marginBottom:12}}><Text style={{color:"#FFFFFF",fontWeight:"700"}}>Reels followers & following →</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={()=>navigation.navigate("ReelFollowNotifications")} style={{padding:14,backgroundColor:"#243047",borderRadius:12,marginBottom:12}}><Text style={{color:"#FFFFFF",fontWeight:"700"}}>Reels follow notifications →</Text></Pressable>
      <View style={styles.hero}>
        {avatarURL ? (
          <Image
            source={{ uri: avatarURL }}
            style={styles.avatar}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.avatarInitials}>
              {getInitials(displayName)}
            </Text>
          </View>
        )}

        <View style={styles.identity}>
          <Text style={styles.displayName} numberOfLines={2}>
            {displayName}
          </Text>

          <Text style={styles.email} numberOfLines={1}>
            {user.email}
          </Text>

          <View style={styles.badgeRow}>
            <View
              style={[
                styles.badge,
                user.email_verified
                  ? styles.verifiedBadge
                  : styles.warningBadge,
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  user.email_verified
                    ? styles.verifiedText
                    : styles.warningText,
                ]}
              >
                {user.email_verified ? "Verified" : "Verification pending"}
              </Text>
            </View>

            <View style={styles.roleBadge}>
              <Text style={styles.roleText}>
                {getRoleLabel(user.platform_role)}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Account</Text>

      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Name</Text>

          <Text style={styles.rowValue} numberOfLines={2}>
            {user.name}
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.row}>
          <Text style={styles.rowLabel}>Email</Text>

          <Text style={styles.rowValue} numberOfLines={2}>
            {user.email}
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.row}>
          <Text style={styles.rowLabel}>Account type</Text>

          <Text style={styles.rowValue}>
            {getRoleLabel(user.platform_role)}
          </Text>
        </View>
      </View>

      {artist ? (
        <>
          <Text style={styles.sectionTitle}>Artist profile</Text>

          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Artist name</Text>

              <Text style={styles.rowValue} numberOfLines={2}>
                {artist.name}
              </Text>
            </View>

            {artist.bio ? (
              <>
                <View style={styles.divider} />

                <View style={styles.bioSection}>
                  <Text style={styles.rowLabel}>Bio</Text>

                  <Text style={styles.bio}>{artist.bio}</Text>
                </View>
              </>
            ) : null}

            <View style={styles.artistStatus}>
              <View style={styles.artistDot} />

              <Text style={styles.artistStatusText}>
                Artist account connected
              </Text>
            </View>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.sectionTitle}>Creator</Text>

          <View style={styles.card}>
            <Text style={styles.creatorTitle}>Listener account</Text>

            <Text style={styles.creatorDescription}>
              Creator onboarding and artist management will appear here when
              enabled for your account.
            </Text>
          </View>
        </>
      )}


      <Text style={styles.sectionTitle}>Music quality</Text>

      <View style={styles.card}>
        <View style={styles.bioSection}>
          <Text style={styles.rowLabel}>Audio streaming</Text>

          <View style={styles.qualityOptions}>
            {(
              [
                { value: "standard", label: "Standard" },
                { value: "data_saver", label: "Data Saver" },
              ] as const
            ).map((option) => {
              const selected = musicQuality === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={`Music quality ${option.label}`}
                  accessibilityState={{ checked: selected, selected }}
                  onPress={() => setMusicQuality(option.value)}
                  style={({ pressed }) => [
                    styles.qualityPill,
                    selected && styles.qualityPillActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.qualityPillText,
                      selected && styles.qualityPillTextActive,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.qualityCaption}>
            Applies from the next track so the current song keeps playing. Songs
            without a smaller version use Standard.
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Session</Text>

      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          disabled={refreshing || signingOut}
          onPress={() => {
            void handleRefresh();
          }}
          style={({ pressed }) => [
            styles.actionButton,
            pressed && styles.pressed,
          ]}
        >
          {refreshing ? (
            <ActivityIndicator size="small" color={colors.primaryOrange} />
          ) : (
            <Text style={styles.actionText}>Refresh account</Text>
          )}
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          accessibilityRole="button"
          disabled={signingOut}
          onPress={() => {
            void handleSignOut();
          }}
          style={({ pressed }) => [
            styles.actionButton,
            pressed && styles.pressed,
          ]}
        >
          {signingOut ? (
            <ActivityIndicator size="small" color={colors.error} />
          ) : (
            <Text style={styles.signOutText}>Sign out</Text>
          )}
        </Pressable>
      </View>

      <Text style={styles.footer}>Salem-X Music</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },

  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: 140,
  },

  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    backgroundColor: colors.background,
  },

  loadingText: {
    color: colors.textSecondary,
    fontSize: 14,
  },

  hero: {
    marginTop: spacing.xxl,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
  },

  avatar: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  avatarFallback: {
    width: 88,
    height: 88,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  avatarInitials: {
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: "900",
  },

  identity: {
    flex: 1,
  },

  displayName: {
    color: colors.textPrimary,
    fontSize: 24,
    lineHeight: 29,
    fontWeight: "900",
  },

  email: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: 14,
  },

  badgeRow: {
    marginTop: spacing.md,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },

  badge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 0,
  },

  verifiedBadge: {
    backgroundColor: "rgba(50,213,131,0.10)",
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  warningBadge: {
    backgroundColor: "rgba(244,140,6,0.10)",
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  badgeText: {
    fontSize: 11,
    fontWeight: "800",
  },

  verifiedText: {
    color: colors.success,
  },

  warningText: {
    color: colors.amber,
  },

  roleBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: "rgba(129,140,248,0.10)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  roleText: {
    color: colors.primaryOrange,
    fontSize: 11,
    fontWeight: "800",
  },

  sectionTitle: {
    marginTop: spacing.xxxl,
    marginBottom: spacing.md,
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: "800",
  },

  card: {
    overflow: "hidden",
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  row: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },

  rowLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
  },

  rowValue: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "600",
    textAlign: "right",
  },

  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: spacing.lg,
    backgroundColor: colors.border,
  },

  bioSection: {
    padding: spacing.lg,
  },

  bio: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
  },

  artistStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: "rgba(129,140,248,0.06)",
  },

  artistDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryOrange,
  },

  artistStatusText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },

  creatorTitle: {
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "800",
  },

  creatorDescription: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },

  errorBox: {
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: "rgba(240,68,56,0.10)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  errorText: {
    color: colors.error,
    fontSize: 13,
    lineHeight: 19,
  },

  qualityOptions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },

  qualityPill: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "rgba(129,140,248,0.10)",
    paddingHorizontal: spacing.md,
  },

  qualityPillActive: {
    backgroundColor: colors.primaryOrange,
  },

  qualityPillText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: "800",
  },

  qualityPillTextActive: {
    color: colors.textPrimary,
  },

  qualityCaption: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },

  actionButton: {
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },

  actionText: {
    color: colors.primaryOrange,
    fontSize: 14,
    fontWeight: "800",
  },

  signOutText: {
    color: colors.error,
    fontSize: 14,
    fontWeight: "800",
  },

  guestTitle: {
    marginTop: spacing.xxxl,
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: "900",
    textAlign: "center",
  },

  guestText: {
    maxWidth: 320,
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },

  guestButton: {
    minHeight: 52,
    marginTop: spacing.xxl,
    paddingHorizontal: spacing.xxl,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.primaryOrange,
  },

  guestButtonText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: "900",
  },

  pressed: {
    opacity: 0.7,
  },

  footer: {
    marginTop: spacing.xxxl,
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
  },
});
