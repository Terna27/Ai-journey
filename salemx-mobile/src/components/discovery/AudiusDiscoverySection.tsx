import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { getAudiusDiscovery } from "../../api/audius";
import { APIError } from "../../api/errors";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import { colors, spacing } from "../../theme";
import type { MusicTrack } from "../../types/music";
import { TrackCard } from "../music/TrackCard";
import { HorizontalCarousel } from "./HorizontalCarousel";
import { SectionHeader } from "./SectionHeader";

const terms = [
  ["Audius API Terms", "https://audius.co/legal/api-terms"],
  ["Audius Privacy Policy", "https://audius.co/legal/privacy-policy"],
] as const;

export function AudiusDiscoverySection() {
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const play = usePlayTrackQueue();

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    void getAudiusDiscovery(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setTracks(result);
        setUnavailable(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setTracks([]);
        // A missing route on an older backend keeps the shelf hidden.
        setUnavailable(error instanceof APIError && error.status === 502);
      })
      .finally(() => clearTimeout(timer));

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]));

  if (tracks.length === 0 && !unavailable) return null;

  return (
    <View>
      <SectionHeader
        title="Discover on Audius"
        subtitle={unavailable ? "Audius is temporarily unavailable." : undefined}
        actionLabel={unavailable ? "Retry" : undefined}
        onActionPress={unavailable ? () => setAttempt((value) => value + 1) : undefined}
      />
      {!unavailable && (
        <>
          <HorizontalCarousel>
            {(cardWidth) => tracks.map((track) => (
              <TrackCard
                key={track.audius?.trackID}
                track={track}
                width={cardWidth}
                onPress={() => play({
                  track,
                  queue: tracks,
                  source: { type: "home", id: "audius-discovery", title: "Discover on Audius" },
                })}
              />
            ))}
          </HorizontalCarousel>
          <View style={styles.links}>
            {terms.map(([label, url]) => (
              <Pressable
                key={url}
                accessibilityRole="link"
                onPress={() => void Linking.openURL(url).catch(() => {})}
                style={styles.link}
              >
                <Text style={styles.linkText}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { color: colors.textSecondary, fontSize: 12 },
});
