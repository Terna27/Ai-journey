import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import type {
  EditorClip,
  EditorFilterType,
  EditorSticker,
  EditorTextOverlay,
} from "../../../types/editor";

type Props = {
  clip: EditorClip | null;
  localMS: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  textOverlays: EditorTextOverlay[];
  stickers: EditorSticker[];
  filter: EditorFilterType;
  volume: number;
  isMuted: boolean;
  onVideoEnd?: () => void;
  onUpdateTextOverlay?: (id: string, updates: Partial<EditorTextOverlay>) => void;
  onRemoveTextOverlay?: (id: string) => void;
  onUpdateSticker?: (id: string, updates: Partial<EditorSticker>) => void;
  onRemoveSticker?: (id: string) => void;
};

export function EditorVideoPreview({
  clip,
  localMS,
  isPlaying,
  onTogglePlay,
  textOverlays,
  stickers,
  filter,
  volume,
  isMuted,
  onVideoEnd,
  onUpdateTextOverlay,
  onRemoveTextOverlay,
  onUpdateSticker,
  onRemoveSticker,
}: Props) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [fullscreen, setFullscreen] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);

  // 20% size increase while respecting device boundaries and 9:16 aspect ratio
  const baseWidth = Math.round(210 * 1.2);   // 252px
  const baseHeight = Math.round(373 * 1.2);  // 448px

  const maxAvailableH = Math.max(340, windowHeight - 340);
  const maxAvailableW = Math.max(220, windowWidth - 32);

  let previewHeight = baseHeight;
  let previewWidth = baseWidth;

  if (previewHeight > maxAvailableH) {
    previewHeight = maxAvailableH;
    previewWidth = Math.round(previewHeight * (9 / 16));
  }
  if (previewWidth > maxAvailableW) {
    previewWidth = maxAvailableW;
    previewHeight = Math.round(previewWidth * (16 / 9));
  }

  const uri = clip?.uri ?? "";
  const speed = clip?.speed ?? 1.0;

  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.muted = isMuted;
    p.volume = isMuted ? 0 : volume;
    p.playbackRate = speed;
  });

  // Keep volume and speed synchronized
  useEffect(() => {
    if (!player) return;
    try {
      player.muted = isMuted;
      player.volume = isMuted ? 0 : volume;
      player.playbackRate = speed;
    } catch {
      // player might be releasing
    }
  }, [player, isMuted, volume, speed]);

  // Keep playback synchronized
  useEffect(() => {
    if (!player) return;
    try {
      if (isPlaying) {
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // ignore
    }
  }, [player, isPlaying]);

  // Seek when playhead / localMS updates significantly from scrubbing
  const lastLocalMSRef = useRef(localMS);
  useEffect(() => {
    if (!player || !clip) return;
    const diff = Math.abs(localMS - lastLocalMSRef.current);
    if (!isPlaying || diff > 400) {
      try {
        player.currentTime = localMS / 1000;
      } catch {
        // ignore
      }
    }
    lastLocalMSRef.current = localMS;
  }, [player, clip, localMS, isPlaying]);

  const renderFilterOverlay = () => {
    switch (filter) {
      case "vivid":
        return <View pointerEvents="none" style={[styles.filterBase, { backgroundColor: "rgba(255,100,50,0.08)" }]} />;
      case "warm":
        return <View pointerEvents="none" style={[styles.filterBase, { backgroundColor: "rgba(255,180,50,0.14)" }]} />;
      case "cool":
        return <View pointerEvents="none" style={[styles.filterBase, { backgroundColor: "rgba(50,150,255,0.12)" }]} />;
      case "vintage":
        return <View pointerEvents="none" style={[styles.filterBase, { backgroundColor: "rgba(180,140,80,0.18)" }]} />;
      case "mono":
        return <View pointerEvents="none" style={[styles.filterBase, { backgroundColor: "rgba(0,0,0,0.35)" }]} />;
      case "dramatic":
        return <View pointerEvents="none" style={[styles.filterBase, { backgroundColor: "rgba(30,10,60,0.2)" }]} />;
      default:
        return null;
    }
  };

  const previewContent = (
    <View style={[styles.previewContainer, { width: previewWidth, height: previewHeight }]}>
      {uri ? (
        <VideoView
          player={player}
          nativeControls={false}
          contentFit="contain"
          style={StyleSheet.absoluteFill}
          onFirstFrameRender={() => setIsReady(true)}
        />
      ) : (
        <View style={styles.noMediaContainer}>
          <Ionicons name="film-outline" size={48} color="#6D5BD0" />
          <Text style={styles.noMediaText}>No video clip selected</Text>
        </View>
      )}

      {/* Filter Overlay */}
      {renderFilterOverlay()}

      {/* Interactive Text Overlays with touch dragging */}
      {textOverlays.map((item) => (
        <DraggableTextItem
          key={item.id}
          item={item}
          containerWidth={previewWidth}
          containerHeight={previewHeight}
          isSelected={selectedOverlayId === item.id}
          onSelect={() => setSelectedOverlayId(item.id)}
          onUpdate={(updates) => onUpdateTextOverlay?.(item.id, updates)}
          onDelete={() => {
            setSelectedOverlayId(null);
            onRemoveTextOverlay?.(item.id);
          }}
        />
      ))}

      {/* Interactive Sticker Overlays with touch dragging and pinch resizing */}
      {stickers.map((item) => (
        <DraggableStickerItem
          key={item.id}
          item={item}
          containerWidth={previewWidth}
          containerHeight={previewHeight}
          isSelected={selectedOverlayId === item.id}
          onSelect={() => setSelectedOverlayId(item.id)}
          onUpdate={(updates) => onUpdateSticker?.(item.id, updates)}
          onDelete={() => {
            setSelectedOverlayId(null);
            onRemoveSticker?.(item.id);
          }}
        />
      ))}

      {/* Center Play/Pause button */}
      {!isPlaying && uri ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Play"
          onPress={() => {
            setSelectedOverlayId(null);
            onTogglePlay();
          }}
          style={styles.centerPlayCircle}
        >
          <Ionicons name="play" size={38} color="#FFFFFF" style={{ marginLeft: 4 }} />
        </Pressable>
      ) : null}

      {/* Fullscreen Toggle */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={fullscreen ? "Exit fullscreen" : "Fullscreen preview"}
        hitSlop={10}
        onPress={() => setFullscreen((v) => !v)}
        style={styles.fullscreenButton}
      >
        <Ionicons
          name={fullscreen ? "contract-outline" : "expand-outline"}
          size={20}
          color="#FFFFFF"
        />
      </Pressable>
    </View>
  );

  if (fullscreen) {
    return (
      <Modal visible animationType="fade" onRequestClose={() => setFullscreen(false)}>
        <View style={styles.modalBackground}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setSelectedOverlayId(null);
              onTogglePlay();
            }}
          >
            {previewContent}
          </Pressable>
        </View>
      </Modal>
    );
  }

  return (
    <Pressable
      style={styles.touchableArea}
      onPress={() => {
        setSelectedOverlayId(null);
        onTogglePlay();
      }}
    >
      {previewContent}
    </Pressable>
  );
}

/**
 * Draggable and selectable Text item directly on video preview
 */
function DraggableTextItem({
  item,
  containerWidth,
  containerHeight,
  isSelected,
  onSelect,
  onUpdate,
  onDelete,
}: {
  item: EditorTextOverlay;
  containerWidth: number;
  containerHeight: number;
  isSelected: boolean;
  onSelect: () => void;
  onUpdate: (updates: Partial<EditorTextOverlay>) => void;
  onDelete: () => void;
}) {
  const [posX, setPosX] = useState(item.positionX);
  const [posY, setPosY] = useState(item.positionY);

  useEffect(() => {
    setPosX(item.positionX);
    setPosY(item.positionY);
  }, [item.positionX, item.positionY]);

  // Mutable refs for stable PanResponder in useRef
  const posXRef = useRef(item.positionX);
  const posYRef = useRef(item.positionY);
  const containerWidthRef = useRef(containerWidth);
  const containerHeightRef = useRef(containerHeight);
  const onSelectRef = useRef(onSelect);
  const onUpdateRef = useRef(onUpdate);
  const startCoordsRef = useRef({ x: item.positionX, y: item.positionY });

  useEffect(() => {
    posXRef.current = posX;
    posYRef.current = posY;
    containerWidthRef.current = containerWidth;
    containerHeightRef.current = containerHeight;
    onSelectRef.current = onSelect;
    onUpdateRef.current = onUpdate;
  }, [posX, posY, containerWidth, containerHeight, onSelect, onUpdate]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 1 || Math.abs(g.dy) > 1,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        onSelectRef.current?.();
        startCoordsRef.current = { x: posXRef.current, y: posYRef.current };
      },
      onPanResponderMove: (_, gesture) => {
        const cw = containerWidthRef.current;
        const ch = containerHeightRef.current;
        if (cw <= 0 || ch <= 0) return;
        const deltaNormX = gesture.dx / cw;
        const deltaNormY = gesture.dy / ch;
        const newX = Math.max(0.02, Math.min(0.85, startCoordsRef.current.x + deltaNormX));
        const newY = Math.max(0.02, Math.min(0.85, startCoordsRef.current.y + deltaNormY));
        posXRef.current = newX;
        posYRef.current = newY;
        setPosX(newX);
        setPosY(newY);
      },
      onPanResponderRelease: () => {
        onUpdateRef.current?.({ positionX: posXRef.current, positionY: posYRef.current });
      },
      onPanResponderTerminate: () => {
        onUpdateRef.current?.({ positionX: posXRef.current, positionY: posYRef.current });
      },
    })
  ).current;

  return (
    <View
      {...panResponder.panHandlers}
      style={[
        styles.textOverlayWrapper,
        {
          left: `${posX * 100}%`,
          top: `${posY * 100}%`,
          backgroundColor: item.backgroundColor || "transparent",
        },
        isSelected && styles.overlaySelected,
      ]}
    >
      <Text
        style={[
          styles.textOverlayContent,
          {
            color: item.color,
            fontSize: item.fontSize,
            fontFamily: item.fontFamily,
          },
        ]}
      >
        {item.text}
      </Text>
      {isSelected ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete text"
          hitSlop={8}
          onPress={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          style={styles.deleteBadge}
        >
          <Ionicons name="close-circle" size={18} color="#EF4444" />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Draggable, resizable (pinch), and selectable Sticker item with stable PanResponder in useRef
 */
function DraggableStickerItem({
  item,
  containerWidth,
  containerHeight,
  isSelected,
  onSelect,
  onUpdate,
  onDelete,
}: {
  item: EditorSticker;
  containerWidth: number;
  containerHeight: number;
  isSelected: boolean;
  onSelect: () => void;
  onUpdate: (updates: Partial<EditorSticker>) => void;
  onDelete: () => void;
}) {
  const [posX, setPosX] = useState(item.positionX);
  const [posY, setPosY] = useState(item.positionY);
  const [scale, setScale] = useState(item.scale);

  useEffect(() => {
    setPosX(item.positionX);
    setPosY(item.positionY);
    setScale(item.scale);
  }, [item.positionX, item.positionY, item.scale]);

  // Mutable refs for stable PanResponder in useRef
  const posXRef = useRef(item.positionX);
  const posYRef = useRef(item.positionY);
  const scaleRef = useRef(item.scale);
  const containerWidthRef = useRef(containerWidth);
  const containerHeightRef = useRef(containerHeight);
  const onSelectRef = useRef(onSelect);
  const onUpdateRef = useRef(onUpdate);

  const startCoordsRef = useRef({ x: item.positionX, y: item.positionY, scale: item.scale });
  const initialDistanceRef = useRef<number | null>(null);

  useEffect(() => {
    posXRef.current = posX;
    posYRef.current = posY;
    scaleRef.current = scale;
    containerWidthRef.current = containerWidth;
    containerHeightRef.current = containerHeight;
    onSelectRef.current = onSelect;
    onUpdateRef.current = onUpdate;
  }, [posX, posY, scale, containerWidth, containerHeight, onSelect, onUpdate]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 1 || Math.abs(g.dy) > 1,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        onSelectRef.current?.();
        startCoordsRef.current = { x: posXRef.current, y: posYRef.current, scale: scaleRef.current };
        if (evt.nativeEvent.touches.length >= 2) {
          const t1 = evt.nativeEvent.touches[0];
          const t2 = evt.nativeEvent.touches[1];
          initialDistanceRef.current = Math.hypot(t2.pageX - t1.pageX, t2.pageY - t1.pageY);
        } else {
          initialDistanceRef.current = null;
        }
      },
      onPanResponderMove: (evt, gesture) => {
        const cw = containerWidthRef.current;
        const ch = containerHeightRef.current;
        if (cw <= 0 || ch <= 0) return;

        // Check for two-finger pinch gesture
        if (evt.nativeEvent.touches.length >= 2) {
          const t1 = evt.nativeEvent.touches[0];
          const t2 = evt.nativeEvent.touches[1];
          const curDist = Math.hypot(t2.pageX - t1.pageX, t2.pageY - t1.pageY);
          if (initialDistanceRef.current && initialDistanceRef.current > 0) {
            const pinchRatio = curDist / initialDistanceRef.current;
            const newScale = Math.max(0.5, Math.min(3.0, startCoordsRef.current.scale * pinchRatio));
            scaleRef.current = newScale;
            setScale(newScale);
          }
          return;
        }

        // Single finger drag
        const deltaNormX = gesture.dx / cw;
        const deltaNormY = gesture.dy / ch;
        const newX = Math.max(0.02, Math.min(0.85, startCoordsRef.current.x + deltaNormX));
        const newY = Math.max(0.02, Math.min(0.85, startCoordsRef.current.y + deltaNormY));
        posXRef.current = newX;
        posYRef.current = newY;
        setPosX(newX);
        setPosY(newY);
      },
      onPanResponderRelease: () => {
        onUpdateRef.current?.({
          positionX: posXRef.current,
          positionY: posYRef.current,
          scale: scaleRef.current,
        });
        initialDistanceRef.current = null;
      },
      onPanResponderTerminate: () => {
        onUpdateRef.current?.({
          positionX: posXRef.current,
          positionY: posYRef.current,
          scale: scaleRef.current,
        });
        initialDistanceRef.current = null;
      },
    })
  ).current;

  return (
    <View
      {...panResponder.panHandlers}
      style={[
        styles.stickerWrapper,
        {
          left: `${posX * 100}%`,
          top: `${posY * 100}%`,
          transform: [{ scale }],
        },
        isSelected && styles.overlaySelected,
      ]}
    >
      <Text style={styles.stickerEmoji}>{item.emoji}</Text>
      {isSelected ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete sticker"
          hitSlop={8}
          onPress={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          style={styles.deleteBadge}
        >
          <Ionicons name="close-circle" size={18} color="#EF4444" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  touchableArea: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
  },
  previewContainer: {
    backgroundColor: "#0D0C11",
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "#262434",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  filterBase: {
    ...StyleSheet.absoluteFill,
  },
  noMediaContainer: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  noMediaText: {
    color: "rgba(255,255,255,0.4)",
    fontSize: 13,
    fontWeight: "500",
  },
  textOverlayWrapper: {
    position: "absolute",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    zIndex: 10,
  },
  textOverlayContent: {
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.8)",
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 3,
  },
  stickerWrapper: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
    padding: 4,
  },
  stickerEmoji: {
    fontSize: 36,
  },
  overlaySelected: {
    borderWidth: 1.5,
    borderColor: "#A78BFA",
    borderRadius: 6,
  },
  deleteBadge: {
    position: "absolute",
    top: -8,
    right: -8,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    zIndex: 20,
  },
  centerPlayCircle: {
    position: "absolute",
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(124, 58, 237, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  fullscreenButton: {
    position: "absolute",
    bottom: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalBackground: {
    flex: 1,
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
  },
});
