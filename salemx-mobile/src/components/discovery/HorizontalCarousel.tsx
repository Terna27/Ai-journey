import { useCallback, useState, type ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import {
  CAROUSEL_CARD_GAP,
  CAROUSEL_LEFT_INSET,
  CAROUSEL_RIGHT_INSET,
  computeCarouselCardWidth,
} from "../../utils/carouselLayout";

type HorizontalCarouselProps = {
  children: (cardWidth: number) => ReactNode;
  leftInset?: number;
  rightInset?: number;
  gap?: number;
  bleedHorizontal?: number;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
};

/**
 * Reusable horizontal carousel that sizes cards from its actual visible width
 * so at rest two full cards and ~30% of a third are shown while keeping
 * section headings aligned and letting the last card scroll fully into view.
 */
export function HorizontalCarousel({
  children,
  leftInset = CAROUSEL_LEFT_INSET,
  rightInset = CAROUSEL_RIGHT_INSET,
  gap = CAROUSEL_CARD_GAP,
  bleedHorizontal = CAROUSEL_LEFT_INSET,
  contentContainerStyle,
  style,
}: HorizontalCarouselProps) {
  const { width: windowWidth } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0) {
      setMeasuredWidth((current) =>
        Math.abs(nextWidth - current) > 0.5 ? nextWidth : current,
      );
    }
  }, []);

  const visibleWidth = measuredWidth > 0 ? measuredWidth : windowWidth;
  const cardWidth = computeCarouselCardWidth({
    visibleWidth,
    leftInset,
    gap,
  });

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      onLayout={handleLayout}
      style={[
        bleedHorizontal !== 0 ? { marginHorizontal: -bleedHorizontal } : null,
        style,
      ]}
      contentContainerStyle={[
        styles.content,
        {
          paddingLeft: leftInset,
          paddingRight: rightInset,
          gap,
        },
        contentContainerStyle,
      ]}
    >
      {children(cardWidth)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: 6,
  },
});
