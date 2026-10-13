import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import { colors, radius } from "../../theme";

type Props = {
  uri?: string | null;
  label: string;
  size: number;
  radiusValue?: number;
};

export function PodcastArtwork({
  uri,
  label,
  size,
  radiusValue = radius.md,
}: Props) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [uri]);

  const dimensions = { width: size, height: size, borderRadius: radiusValue };

  if (!uri || failed) {
    return (
      <View style={[styles.artwork, styles.fallback, dimensions]}>
        <Text style={styles.mark}>◉</Text>
      </View>
    );
  }

  return (
    <Image
      accessibilityLabel={label}
      source={{ uri }}
      resizeMode="cover"
      onError={() => setFailed(true)}
      style={[styles.artwork, dimensions]}
    />
  );
}

const styles = StyleSheet.create({
  artwork: { backgroundColor: colors.surfaceElevated },
  fallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },
  mark: { color: colors.primaryOrange, fontSize: 28, fontWeight: "900" },
});
