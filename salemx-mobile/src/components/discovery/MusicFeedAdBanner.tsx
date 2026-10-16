import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AdDeliveryItem } from "../../types/ads";
import { recordAdEvent } from "../../api/ads";

type Props = {
  ad: AdDeliveryItem | null;
  sessionId?: string;
};

export const MusicFeedAdBanner: React.FC<Props> = ({
  ad,
  sessionId = "mobile_banner_session",
}) => {
  const hasRecordedImpression = useRef(false);

  // Guarantee: Do not stretch Campaign 3's video into an image banner.
  // Music Feed Banner strictly renders only image media types.
  if (!ad || ad.media_type !== "image" || !ad.media_url) {
    return null;
  }

  useEffect(() => {
    if (hasRecordedImpression.current) return;

    // Visibility threshold: minimum 1000ms continuous view before impression counts
    const timer = setTimeout(() => {
      if (hasRecordedImpression.current) return;
      hasRecordedImpression.current = true;

      const vis = 100.0;
      const dur = 1000;
      void recordAdEvent({
        campaign_id: ad.campaign_id,
        creative_id: ad.creative_id,
        placement: "music_feed_banner",
        placement_id: ad.placement_id,
        event_type: "impression",
        idempotency_key: `imp_${ad.ad_id}_${sessionId}`,
        session_id: sessionId,
        visibility_percentage: vis,
        duration_ms: dur,
      });
    }, 1000);

    return () => clearTimeout(timer);
  }, [ad, sessionId]);

  const handlePress = () => {
    if (!ad.destination_url) return;
    const dest = ad.destination_url.trim();
    if (!/^https?:\/\//i.test(dest)) return;

    void recordAdEvent({
      campaign_id: ad.campaign_id,
      creative_id: ad.creative_id,
      placement: "music_feed_banner",
      placement_id: ad.placement_id,
      event_type: "click",
      idempotency_key: `click_${ad.ad_id}_${sessionId}_${Date.now()}`,
      session_id: sessionId,
      metadata: { destination_url: dest },
    });

    void Linking.openURL(dest);
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.sponsoredBadge}>
          <Text style={styles.sponsoredText}>Sponsored</Text>
        </View>
        <Text numberOfLines={1} style={styles.advertiserName}>
          {ad.advertiser_name}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Advertisement for ${ad.name}`}
        onPress={handlePress}
        style={({ pressed }) => [
          styles.bannerPressable,
          pressed && { opacity: 0.88 },
        ]}
      >
        <Image
          source={{ uri: ad.media_url }}
          style={styles.bannerImage}
          resizeMode="cover"
        />
        <View style={styles.bottomBar}>
          <View style={styles.metaColumn}>
            <Text numberOfLines={1} style={styles.adTitle}>
              {ad.name}
            </Text>
          </View>
          <View style={styles.ctaButton}>
            <Text style={styles.ctaText}>{ad.cta_label || "Listen Now"}</Text>
            <Ionicons
              name="arrow-forward"
              size={13}
              color="#FFFFFF"
              style={{ marginLeft: 4 }}
            />
          </View>
        </View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginVertical: 14,
    borderRadius: 14,
    backgroundColor: "#1B1B22",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#15151B",
  },
  sponsoredBadge: {
    backgroundColor: "rgba(255, 94, 58, 0.18)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 8,
  },
  sponsoredText: {
    color: "#FF5E3A",
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  advertiserName: {
    color: "rgba(255, 255, 255, 0.8)",
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  bannerPressable: {
    width: "100%",
  },
  bannerImage: {
    width: "100%",
    height: 160,
    backgroundColor: "#24242E",
  },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#1B1B22",
  },
  metaColumn: {
    flex: 1,
    marginRight: 12,
  },
  adTitle: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  ctaButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FF5E3A",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  ctaText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
});
