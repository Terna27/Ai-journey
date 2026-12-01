import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GestureResponderEvent,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { BeatMarker, EditorAudioTrack, EditorClip } from "../../../types/editor";

type Props = {
  clips: EditorClip[];
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onAddMedia: () => void;
  onRemoveClip: (clipId: string) => void;
  onReorderClips?: (fromIndex: number, toIndex: number) => void;
  onPressTrimHandle?: () => void;
  audioTrack: EditorAudioTrack | null;
  beatMarkers?: BeatMarker[];
  onPressAudioTrack: () => void;
  onUpdateMusicTimeline?: (startMS: number, endMS: number, offsetMS?: number) => void;
  playheadMS: number;
  totalDurationMS: number;
  onSeek: (ms: number) => void;
  onTrimClip?: (clipId: string, startMS: number, endMS: number) => void;
};

const BASE_PX_PER_SECOND = 40; // 40 pixels per second at 1.0x zoom

function formatRulerTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function EditorTimeline({
  clips,
  selectedClipId,
  onSelectClip,
  onAddMedia,
  onRemoveClip,
  onReorderClips,
  onPressTrimHandle,
  audioTrack,
  beatMarkers,
  onPressAudioTrack,
  onUpdateMusicTimeline,
  playheadMS,
  totalDurationMS,
  onSeek,
  onTrimClip,
}: Props) {
  const { width: screenWidth } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef<number>(0);

  // Timeline Zoom Level (1.0x, 1.5x, 2.0x)
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const pxPerSecond = BASE_PX_PER_SECOND * zoomLevel;
  const pxPerMS = pxPerSecond / 1000;

  // Global dragging state to prevent ScrollView interference
  const [isDraggingAny, setIsDraggingAny] = useState(false);
  const [isDraggingPlayhead, setIsDraggingPlayhead] = useState(false);

  // Mutable refs for stable PanResponders
  const playheadMSRef = useRef(playheadMS);
  const totalDurationMSRef = useRef(totalDurationMS);
  const pxPerMSRef = useRef(pxPerMS);
  const onSeekRef = useRef(onSeek);

  useEffect(() => {
    playheadMSRef.current = playheadMS;
  }, [playheadMS]);

  useEffect(() => {
    totalDurationMSRef.current = totalDurationMS;
    pxPerMSRef.current = pxPerMS;
    onSeekRef.current = onSeek;
  }, [totalDurationMS, pxPerMS, onSeek]);

  const totalSeconds = Math.max(1, Math.ceil(totalDurationMS / 1000));
  const timelineContentWidth = Math.max(screenWidth - 40, totalDurationMS * pxPerMS + 160);

  // Time ruler ticks (every 1 second)
  const rulerTicks = useMemo(() => {
    const ticks = [];
    for (let s = 0; s <= totalSeconds + 2; s++) {
      ticks.push(s);
    }
    return ticks;
  }, [totalSeconds]);

  // Tap anywhere on timeline background to seek
  const handleTimelinePress = (e: GestureResponderEvent) => {
    const touchX = e.nativeEvent.locationX;
    const targetMS = Math.max(0, Math.min(totalDurationMSRef.current, touchX / pxPerMSRef.current));
    onSeekRef.current(targetMS);
  };

  const playheadPositionX = playheadMS * pxPerMS;

  // 1. Stable Draggable Playhead PanResponder in useRef
  const playheadDragStartRef = useRef(playheadMS);
  const playheadPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 1,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setIsDraggingAny(true);
        setIsDraggingPlayhead(true);
        playheadDragStartRef.current = playheadMSRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        const deltaMS = gesture.dx / pxPerMSRef.current;
        const targetMS = Math.max(
          0,
          Math.min(totalDurationMSRef.current, playheadDragStartRef.current + deltaMS)
        );
        onSeekRef.current(targetMS);
      },
      onPanResponderRelease: () => {
        setIsDraggingAny(false);
        setIsDraggingPlayhead(false);
      },
      onPanResponderTerminate: () => {
        setIsDraggingAny(false);
        setIsDraggingPlayhead(false);
      },
    })
  ).current;

  // 2. Stable Ruler Scrubbing PanResponder in useRef
  const rulerPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        setIsDraggingAny(true);
        const touchX = e.nativeEvent.locationX;
        const targetMS = Math.max(0, Math.min(totalDurationMSRef.current, touchX / pxPerMSRef.current));
        onSeekRef.current(targetMS);
      },
      onPanResponderMove: (e) => {
        const touchX = e.nativeEvent.locationX;
        const targetMS = Math.max(0, Math.min(totalDurationMSRef.current, touchX / pxPerMSRef.current));
        onSeekRef.current(targetMS);
      },
      onPanResponderRelease: () => {
        setIsDraggingAny(false);
      },
      onPanResponderTerminate: () => {
        setIsDraggingAny(false);
      },
    })
  ).current;

  // Zoom toggles
  const handleZoomIn = () => {
    setZoomLevel((z) => Math.min(2.0, Number((z + 0.5).toFixed(1))));
  };
  const handleZoomOut = () => {
    setZoomLevel((z) => Math.max(1.0, Number((z - 0.5).toFixed(1))));
  };

  // Waveform visualization bars
  const waveformHeights = [
    12, 18, 24, 16, 28, 32, 20, 14, 26, 30, 22, 16, 24, 28, 18, 14, 22, 30, 26,
    18, 24, 20, 16, 28, 32, 22, 18, 24, 14, 20, 28, 30, 16, 22, 26, 18, 14, 22,
    26, 30, 20, 16, 24, 28, 18, 14, 22, 30, 24, 18,
  ];

  return (
    <View style={styles.container}>
      {/* Zoom and Time Controls Header Bar */}
      <View style={styles.timelineControlsHeader}>
        <View style={styles.timeDisplayBadge}>
          <Ionicons name="time-outline" size={12} color="#A78BFA" />
          <Text style={styles.timeDisplayText}>
            {formatRulerTime(Math.floor(playheadMS / 1000))} / {formatRulerTime(Math.floor(totalDurationMS / 1000))}
          </Text>
        </View>

        <View style={styles.zoomControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom out timeline"
            disabled={zoomLevel <= 1.0}
            onPress={handleZoomOut}
            style={[styles.zoomBtn, zoomLevel <= 1.0 && styles.zoomBtnDisabled]}
          >
            <Ionicons name="remove" size={14} color={zoomLevel <= 1.0 ? "rgba(255,255,255,0.2)" : "#FFFFFF"} />
          </Pressable>
          <View style={styles.zoomBadge}>
            <Text style={styles.zoomText}>{zoomLevel.toFixed(1)}x</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom in timeline"
            disabled={zoomLevel >= 2.0}
            onPress={handleZoomIn}
            style={[styles.zoomBtn, zoomLevel >= 2.0 && styles.zoomBtnDisabled]}
          >
            <Ionicons name="add" size={14} color={zoomLevel >= 2.0 ? "rgba(255,255,255,0.2)" : "#FFFFFF"} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEnabled={!isDraggingAny}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.scrollContent,
          { minWidth: timelineContentWidth + 60 },
        ]}
      >
        <Pressable
          style={[styles.timelineBoard, { width: timelineContentWidth }]}
          onPress={handleTimelinePress}
        >
          {/* Time Ruler with Direct Scrubbing */}
          <View style={styles.rulerContainer} {...rulerPanResponder.panHandlers}>
            {rulerTicks.map((sec) => (
              <View
                key={sec}
                style={[
                  styles.rulerTick,
                  { left: sec * pxPerSecond },
                ]}
              >
                <View style={sec % 5 === 0 ? styles.majorTick : styles.minorTick} />
                {sec % 2 === 0 ? (
                  <Text style={styles.rulerText}>{formatRulerTime(sec)}</Text>
                ) : null}
              </View>
            ))}
          </View>

          {/* Video Track */}
          <View style={styles.videoTrack}>
            {clips.map((clip, index) => {
              const isSelected = clip.id === selectedClipId;
              const clipEffectiveDuration =
                (clip.trimEndMS - clip.trimStartMS) / (clip.speed || 1);
              const clipWidth = Math.max(50, clipEffectiveDuration * pxPerMS);

              return (
                <View
                  key={clip.id}
                  style={[
                    styles.clipBlock,
                    { width: clipWidth },
                    isSelected && styles.clipBlockSelected,
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Clip ${index + 1}`}
                    onPress={() => onSelectClip(clip.id)}
                    style={StyleSheet.absoluteFill}
                  >
                    {/* Clip thumbnails background simulation */}
                    <View style={styles.clipThumbnailStrip}>
                      <View style={styles.thumbnailFrame}>
                        <Ionicons name="film-outline" size={14} color="rgba(255,255,255,0.4)" />
                      </View>
                      <View style={styles.thumbnailFrame}>
                        <Ionicons name="image-outline" size={14} color="rgba(255,255,255,0.4)" />
                      </View>
                    </View>

                    {/* Clip Info Badge */}
                    <View style={styles.clipMetaRow}>
                      <Text numberOfLines={1} style={styles.clipDurationText}>
                        {(clipEffectiveDuration / 1000).toFixed(1)}s
                      </Text>
                      {clip.speed !== 1 ? (
                        <View style={styles.speedBadge}>
                          <Text style={styles.speedText}>{clip.speed}x</Text>
                        </View>
                      ) : null}
                    </View>
                  </Pressable>

                  {/* Draggable Left Trim Handle when selected */}
                  {isSelected ? (
                    <DraggableClipTrimHandle
                      side="left"
                      clip={clip}
                      pxPerMS={pxPerMS}
                      onTrim={(start, end) => onTrimClip?.(clip.id, start, end)}
                      onPress={onPressTrimHandle}
                      onDragStateChange={setIsDraggingAny}
                    />
                  ) : null}

                  {/* Draggable Right Trim Handle when selected */}
                  {isSelected ? (
                    <DraggableClipTrimHandle
                      side="right"
                      clip={clip}
                      pxPerMS={pxPerMS}
                      onTrim={(start, end) => onTrimClip?.(clip.id, start, end)}
                      onPress={onPressTrimHandle}
                      onDragStateChange={setIsDraggingAny}
                    />
                  ) : null}

                  {/* Reorder Buttons when selected (if multiple clips) */}
                  {isSelected && clips.length > 1 ? (
                    <View style={styles.reorderGroup}>
                      {index > 0 ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Move clip left"
                          hitSlop={6}
                          onPress={(e) => {
                            e.stopPropagation();
                            onReorderClips?.(index, index - 1);
                          }}
                          style={styles.reorderBtn}
                        >
                          <Ionicons name="chevron-back" size={12} color="#FFFFFF" />
                        </Pressable>
                      ) : null}
                      {index < clips.length - 1 ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Move clip right"
                          hitSlop={6}
                          onPress={(e) => {
                            e.stopPropagation();
                            onReorderClips?.(index, index + 1);
                          }}
                          style={styles.reorderBtn}
                        >
                          <Ionicons name="chevron-forward" size={12} color="#FFFFFF" />
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Remove Clip Button (if multiple clips) */}
                  {isSelected && clips.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Remove clip"
                      hitSlop={8}
                      onPress={(e) => {
                        e.stopPropagation();
                        onRemoveClip(clip.id);
                      }}
                      style={styles.removeClipButton}
                    >
                      <Ionicons name="trash-outline" size={13} color="#FFFFFF" />
                    </Pressable>
                  ) : null}
                </View>
              );
            })}

            {/* Add Media Button at end of video track */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add media"
              onPress={onAddMedia}
              style={styles.addMediaButton}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" />
              <Text style={styles.addMediaText}>Add Media</Text>
            </Pressable>
          </View>

          {/* Dedicated Audio Track Row */}
          <View style={styles.audioTrackRow}>
            {audioTrack ? (
              <DraggableMusicBlock
                audioTrack={audioTrack}
                beatMarkers={beatMarkers}
                totalDurationMS={totalDurationMS}
                pxPerMS={pxPerMS}
                onPress={onPressAudioTrack}
                onUpdateTimeline={onUpdateMusicTimeline}
                onDragStateChange={setIsDraggingAny}
                waveformHeights={waveformHeights}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add background music"
                onPress={onPressAudioTrack}
                style={styles.addAudioPlaceholder}
              >
                <Ionicons name="musical-notes-outline" size={15} color="#A78BFA" />
                <Text style={styles.addAudioText}>+ Add Sound</Text>
              </Pressable>
            )}
          </View>

          {/* Interactive Vertical Playhead Indicator */}
          <View
            style={[styles.playheadLine, { left: playheadPositionX }]}
            pointerEvents="box-none"
          >
            <View
              style={[
                styles.playheadHandle,
                isDraggingPlayhead && styles.playheadHandleActive,
              ]}
              hitSlop={{ top: 15, bottom: 25, left: 20, right: 20 }}
              {...playheadPanResponder.panHandlers}
            >
              <Ionicons name="swap-horizontal" size={12} color="#FFFFFF" />
            </View>
          </View>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/**
 * Draggable Trim Handle on selected video clip with stable PanResponder in useRef
 */
function DraggableClipTrimHandle({
  side,
  clip,
  pxPerMS,
  onTrim,
  onPress,
  onDragStateChange,
}: {
  side: "left" | "right";
  clip: EditorClip;
  pxPerMS: number;
  onTrim: (startMS: number, endMS: number) => void;
  onPress?: () => void;
  onDragStateChange: (dragging: boolean) => void;
}) {
  const [isDragging, setIsDragging] = useState(false);

  // Mutable refs to keep PanResponder stable
  const clipRef = useRef(clip);
  const pxPerMSRef = useRef(pxPerMS);
  const onTrimRef = useRef(onTrim);
  const startValRef = useRef(side === "left" ? clip.trimStartMS : clip.trimEndMS);

  useEffect(() => {
    clipRef.current = clip;
    pxPerMSRef.current = pxPerMS;
    onTrimRef.current = onTrim;
  }, [clip, pxPerMS, onTrim]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 1,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setIsDragging(true);
        onDragStateChange(true);
        startValRef.current = side === "left" ? clipRef.current.trimStartMS : clipRef.current.trimEndMS;
      },
      onPanResponderMove: (_, gesture) => {
        const c = clipRef.current;
        const deltaMS = (gesture.dx / pxPerMSRef.current) * (c.speed || 1);
        if (side === "left") {
          const maxStart = c.trimEndMS - 500;
          const newStart = Math.max(0, Math.min(maxStart, startValRef.current + deltaMS));
          onTrimRef.current(Math.round(newStart), c.trimEndMS);
        } else {
          const minEnd = c.trimStartMS + 500;
          const newEnd = Math.min(c.durationMS, Math.max(minEnd, startValRef.current + deltaMS));
          onTrimRef.current(c.trimStartMS, Math.round(newEnd));
        }
      },
      onPanResponderRelease: () => {
        setIsDragging(false);
        onDragStateChange(false);
      },
      onPanResponderTerminate: () => {
        setIsDragging(false);
        onDragStateChange(false);
      },
    })
  ).current;

  return (
    <View
      {...panResponder.panHandlers}
      hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
      style={[
        side === "left" ? styles.leftTrimHandle : styles.rightTrimHandle,
        isDragging && styles.trimHandleActive,
      ]}
    >
      <View style={styles.handleGripLine} />
    </View>
  );
}

/**
 * Draggable Music Block with horizontal timeline moving, left/right trim handles, and stable PanResponders
 */
function DraggableMusicBlock({
  audioTrack,
  beatMarkers,
  totalDurationMS,
  pxPerMS,
  onPress,
  onUpdateTimeline,
  onDragStateChange,
  waveformHeights,
}: {
  audioTrack: EditorAudioTrack;
  beatMarkers?: BeatMarker[];
  totalDurationMS: number;
  pxPerMS: number;
  onPress: () => void;
  onUpdateTimeline?: (startMS: number, endMS: number, offsetMS?: number) => void;
  onDragStateChange: (dragging: boolean) => void;
  waveformHeights: number[];
}) {
  const [isDraggingBody, setIsDraggingBody] = useState(false);
  const [isDraggingLeftHandle, setIsDraggingLeftHandle] = useState(false);
  const [isDraggingRightHandle, setIsDraggingRightHandle] = useState(false);

  // Mutable refs for stable PanResponders
  const audioTrackRef = useRef(audioTrack);
  const totalDurationMSRef = useRef(totalDurationMS);
  const pxPerMSRef = useRef(pxPerMS);
  const onUpdateTimelineRef = useRef(onUpdateTimeline);

  useEffect(() => {
    audioTrackRef.current = audioTrack;
    totalDurationMSRef.current = totalDurationMS;
    pxPerMSRef.current = pxPerMS;
    onUpdateTimelineRef.current = onUpdateTimeline;
  }, [audioTrack, totalDurationMS, pxPerMS, onUpdateTimeline]);

  // 1. PanResponder for Dragging the entire block along project timeline
  const dragStartRef = useRef({ startMS: audioTrack.startMS, endMS: audioTrack.endMS });
  const bodyPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setIsDraggingBody(true);
        onDragStateChange(true);
        dragStartRef.current = {
          startMS: audioTrackRef.current.startMS,
          endMS: audioTrackRef.current.endMS,
        };
      },
      onPanResponderMove: (_, gesture) => {
        const deltaMS = gesture.dx / pxPerMSRef.current;
        const trackLen = dragStartRef.current.endMS - dragStartRef.current.startMS;
        const maxStart = Math.max(0, totalDurationMSRef.current - 500);
        const newStart = Math.max(0, Math.min(maxStart, dragStartRef.current.startMS + deltaMS));
        const newEnd = newStart + trackLen;
        onUpdateTimelineRef.current?.(Math.round(newStart), Math.round(newEnd));
      },
      onPanResponderRelease: () => {
        setIsDraggingBody(false);
        onDragStateChange(false);
      },
      onPanResponderTerminate: () => {
        setIsDraggingBody(false);
        onDragStateChange(false);
      },
    })
  ).current;

  // 2. PanResponder for Music Left Handle (Project Start Trim)
  const leftTrimStartRef = useRef(audioTrack.startMS);
  const leftHandlePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 1,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setIsDraggingLeftHandle(true);
        onDragStateChange(true);
        leftTrimStartRef.current = audioTrackRef.current.startMS;
      },
      onPanResponderMove: (_, gesture) => {
        const deltaMS = gesture.dx / pxPerMSRef.current;
        const curEnd = audioTrackRef.current.endMS;
        const maxStart = curEnd - 1000; // minimum 1s duration
        const newStart = Math.max(0, Math.min(maxStart, leftTrimStartRef.current + deltaMS));
        onUpdateTimelineRef.current?.(Math.round(newStart), curEnd);
      },
      onPanResponderRelease: () => {
        setIsDraggingLeftHandle(false);
        onDragStateChange(false);
      },
      onPanResponderTerminate: () => {
        setIsDraggingLeftHandle(false);
        onDragStateChange(false);
      },
    })
  ).current;

  // 3. PanResponder for Music Right Handle (Project End Trim)
  const rightTrimStartRef = useRef(audioTrack.endMS);
  const rightHandlePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 1,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setIsDraggingRightHandle(true);
        onDragStateChange(true);
        rightTrimStartRef.current = audioTrackRef.current.endMS;
      },
      onPanResponderMove: (_, gesture) => {
        const deltaMS = gesture.dx / pxPerMSRef.current;
        const curStart = audioTrackRef.current.startMS;
        const minEnd = curStart + 1000;
        const newEnd = Math.max(minEnd, rightTrimStartRef.current + deltaMS);
        onUpdateTimelineRef.current?.(curStart, Math.round(newEnd));
      },
      onPanResponderRelease: () => {
        setIsDraggingRightHandle(false);
        onDragStateChange(false);
      },
      onPanResponderTerminate: () => {
        setIsDraggingRightHandle(false);
        onDragStateChange(false);
      },
    })
  ).current;

  const blockLeft = audioTrack.startMS * pxPerMS;
  const selectedDurationSec = ((audioTrack.endMS - audioTrack.startMS) / 1000).toFixed(1);
  const blockWidth = Math.max(80, (audioTrack.endMS - audioTrack.startMS) * pxPerMS);

  return (
    <View
      style={[
        styles.audioBlock,
        {
          left: blockLeft,
          width: blockWidth,
        },
        isDraggingBody && styles.audioBlockDragging,
      ]}
    >
      {/* Draggable Left Handle */}
      <View
        {...leftHandlePanResponder.panHandlers}
        hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
        style={[styles.musicTrimHandle, styles.musicTrimHandleLeft, isDraggingLeftHandle && styles.musicTrimActive]}
      >
        <View style={styles.musicHandleGrip} />
      </View>

      {/* Main Draggable Block Body */}
      <View
        style={styles.audioBodyContent}
        {...bodyPanResponder.panHandlers}
      >
        <Pressable onPress={onPress} style={styles.audioMetaPressable}>
          <View style={styles.audioInfo}>
            <Ionicons name="musical-notes" size={13} color="#FFFFFF" />
            <Text numberOfLines={1} style={styles.audioTitle}>
              {audioTrack.title}
            </Text>
            <View style={styles.audioDurationPill}>
              <Text style={styles.audioDurationText}>{selectedDurationSec}s</Text>
            </View>
          </View>

          {/* Purple Audio Waveform visualization */}
          <View style={styles.waveformContainer}>
            {waveformHeights.map((h, i) => (
              <View
                key={i}
                style={[
                  styles.waveformBar,
                  { height: Math.max(4, Math.round(h * (audioTrack.volume ?? 1.0))) },
                ]}
              />
            ))}
          </View>

          {/* Beat Markers directly on the music waveform */}
          {beatMarkers && beatMarkers.length > 0 && (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              {beatMarkers.map((beat, bIdx) => {
                const beatX = beat.timestampMS * pxPerMS;
                const trackDurationMS = audioTrack.endMS - audioTrack.startMS;
                if (beat.timestampMS < 0 || beat.timestampMS > trackDurationMS) {
                  return null;
                }
                return (
                  <View
                    key={`beat-${bIdx}`}
                    style={[
                      styles.beatTick,
                      beat.isDownbeat ? styles.beatTickDownbeat : styles.beatTickPulse,
                      { left: beatX },
                    ]}
                  >
                    {beat.isDownbeat && <View style={styles.downbeatDiamond} />}
                  </View>
                );
              })}
            </View>
          )}
        </Pressable>
      </View>

      {/* Draggable Right Handle */}
      <View
        {...rightHandlePanResponder.panHandlers}
        hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
        style={[styles.musicTrimHandle, styles.musicTrimHandleRight, isDraggingRightHandle && styles.musicTrimActive]}
      >
        <View style={styles.musicHandleGrip} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#13121C",
    paddingTop: 8,
    paddingBottom: 6,
    borderTopWidth: 1,
    borderTopColor: "#222030",
  },
  timelineControlsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  timeDisplayBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.06)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  timeDisplayText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#E2E8F0",
  },
  zoomControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  zoomBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  zoomBtnDisabled: {
    opacity: 0.4,
  },
  zoomBadge: {
    paddingHorizontal: 6,
  },
  zoomText: {
    fontSize: 11,
    fontWeight: "600",
    color: "rgba(255,255,255,0.7)",
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  timelineBoard: {
    height: 148,
    position: "relative",
  },
  rulerContainer: {
    height: 24,
    position: "relative",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  rulerTick: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 1,
  },
  majorTick: {
    height: 8,
    width: 1,
    backgroundColor: "rgba(255,255,255,0.4)",
  },
  minorTick: {
    height: 4,
    width: 1,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  rulerText: {
    position: "absolute",
    top: 9,
    left: 2,
    fontSize: 9,
    color: "rgba(255,255,255,0.5)",
    fontWeight: "500",
  },
  videoTrack: {
    flexDirection: "row",
    alignItems: "center",
    height: 64,
    marginTop: 6,
  },
  clipBlock: {
    height: 60,
    backgroundColor: "#221F33",
    borderRadius: 8,
    marginRight: 4,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "transparent",
    position: "relative",
  },
  clipBlockSelected: {
    borderColor: "#8B5CF6",
    backgroundColor: "#2E2A45",
  },
  clipThumbnailStrip: {
    flexDirection: "row",
    height: "100%",
    width: "100%",
    justifyContent: "space-around",
    alignItems: "center",
    opacity: 0.4,
  },
  thumbnailFrame: {
    alignItems: "center",
    justifyContent: "center",
  },
  clipMetaRow: {
    position: "absolute",
    bottom: 4,
    left: 6,
    right: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  clipDurationText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  speedBadge: {
    backgroundColor: "rgba(16,185,129,0.85)",
    borderRadius: 4,
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  speedText: {
    fontSize: 8,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  leftTrimHandle: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 16,
    backgroundColor: "#8B5CF6",
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
  },
  rightTrimHandle: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: 16,
    backgroundColor: "#8B5CF6",
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
  },
  trimHandleActive: {
    backgroundColor: "#A78BFA",
    width: 20,
  },
  handleGripLine: {
    width: 2,
    height: 18,
    backgroundColor: "#FFFFFF",
    borderRadius: 1,
  },
  reorderGroup: {
    position: "absolute",
    top: 3,
    left: 18,
    flexDirection: "row",
    gap: 3,
    zIndex: 25,
  },
  reorderBtn: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  removeClipButton: {
    position: "absolute",
    top: 3,
    right: 18,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(239,68,68,0.85)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 25,
  },
  addMediaButton: {
    height: 60,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderStyle: "dashed",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  addMediaText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
  audioTrackRow: {
    height: 44,
    marginTop: 6,
    position: "relative",
  },
  audioBlock: {
    position: "absolute",
    height: 42,
    backgroundColor: "#31264E",
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "#7C3AED",
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
  },
  audioBlockDragging: {
    borderColor: "#F59E0B",
    backgroundColor: "#423269",
    elevation: 4,
  },
  audioBodyContent: {
    flex: 1,
    height: "100%",
  },
  audioMetaPressable: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  audioInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    zIndex: 5,
  },
  audioTitle: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
    maxWidth: 120,
  },
  audioDurationPill: {
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  audioDurationText: {
    color: "#A78BFA",
    fontSize: 9,
    fontWeight: "700",
  },
  waveformContainer: {
    flexDirection: "row",
    alignItems: "center",
    height: 16,
    gap: 2,
    marginTop: 2,
    opacity: 0.6,
  },
  waveformBar: {
    width: 2,
    backgroundColor: "#C4B5FD",
    borderRadius: 1,
  },
  musicTrimHandle: {
    width: 14,
    height: "100%",
    backgroundColor: "#7C3AED",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },
  musicTrimHandleLeft: {
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
  },
  musicTrimHandleRight: {
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
  },
  musicTrimActive: {
    backgroundColor: "#F59E0B",
    width: 16,
  },
  musicHandleGrip: {
    width: 2,
    height: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 1,
  },
  addAudioPlaceholder: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "rgba(124,58,237,0.12)",
    borderWidth: 1,
    borderColor: "rgba(124,58,237,0.25)",
    borderStyle: "dashed",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
  },
  addAudioText: {
    color: "#A78BFA",
    fontSize: 12,
    fontWeight: "600",
  },
  playheadLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: "#FFFFFF",
    zIndex: 100,
    alignItems: "center",
  },
  playheadHandle: {
    width: 24,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#8B5CF6",
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 0,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 3,
  },
  playheadHandleActive: {
    backgroundColor: "#EC4899",
    transform: [{ scale: 1.15 }],
  },
  beatTick: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    alignItems: "center",
  },
  beatTickDownbeat: {
    backgroundColor: "#FBBF24",
    zIndex: 4,
  },
  beatTickPulse: {
    backgroundColor: "rgba(167, 139, 250, 0.6)",
    width: 1.5,
    top: 8,
    bottom: 4,
    zIndex: 2,
  },
  downbeatDiamond: {
    width: 5,
    height: 5,
    backgroundColor: "#FBBF24",
    transform: [{ rotate: "45deg" }],
    position: "absolute",
    top: -2,
  },
});
