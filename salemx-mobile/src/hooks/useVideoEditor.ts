import { useCallback, useMemo, useRef, useState } from "react";
import type {
  BeatAnalysisResult,
  BeatSyncIntensity,
  EditorAudioTrack,
  EditorClip,
  EditorFilterType,
  EditorProjectManifest,
  EditorStateSnapshot,
  EditorSticker,
  EditorTextOverlay,
  EditorToolType,
} from "../types/editor";
import { synchronizeClipsToBeats } from "../utils/beatSync";

export function useVideoEditor(initialClips: EditorClip[] = []) {
  const [clips, setClips] = useState<EditorClip[]>(initialClips);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    initialClips[0]?.id ?? null
  );
  const [activeTool, setActiveTool] = useState<EditorToolType>("none");

  const [playheadMS, setPlayheadMS] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [audioTrack, setAudioTrack] = useState<EditorAudioTrack | null>(null);
  const [originalAudioVolume, setOriginalAudioVolume] = useState<number>(1.0);
  const [originalAudioMuted, setOriginalAudioMuted] = useState<boolean>(false);

  const [textOverlays, setTextOverlays] = useState<EditorTextOverlay[]>([]);
  const [stickers, setStickers] = useState<EditorSticker[]>([]);
  const [filter, setFilter] = useState<EditorFilterType>("normal");
  const [filterIntensity, setFilterIntensity] = useState<number>(1.0);

  // Beat Synchronization state
  const [beatAnalysis, setBeatAnalysis] = useState<BeatAnalysisResult | null>(null);
  const [appliedBeatSync, setAppliedBeatSync] = useState<{
    intensity: BeatSyncIntensity;
    appliedAt: number;
    bpm: number;
  } | null>(null);

  // History stack for Undo and Redo
  const [history, setHistory] = useState<EditorStateSnapshot[]>([]);
  const [future, setFuture] = useState<EditorStateSnapshot[]>([]);

  // Capture current state snapshot
  const currentSnapshot = useCallback((): EditorStateSnapshot => {
    return {
      clips: clips.map((c) => ({ ...c })),
      audioTrack: audioTrack ? { ...audioTrack } : null,
      originalAudioVolume,
      originalAudioMuted,
      textOverlays: textOverlays.map((t) => ({ ...t })),
      stickers: stickers.map((s) => ({ ...s })),
      filter,
      filterIntensity,
      beatSync: appliedBeatSync ? { ...appliedBeatSync } : undefined,
    };
  }, [clips, audioTrack, originalAudioVolume, originalAudioMuted, textOverlays, stickers, filter, filterIntensity, appliedBeatSync]);

  const pushHistory = useCallback(() => {
    setHistory((prev) => [...prev.slice(-30), currentSnapshot()]);
    setFuture([]); // clear redo on new action
  }, [currentSnapshot]);

  const undo = useCallback(() => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    const current = currentSnapshot();

    setHistory((prev) => prev.slice(0, prev.length - 1));
    setFuture((prev) => [current, ...prev]);

    setClips(previous.clips);
    setAudioTrack(previous.audioTrack);
    setOriginalAudioVolume(previous.originalAudioVolume);
    setOriginalAudioMuted(previous.originalAudioMuted);
    setTextOverlays(previous.textOverlays);
    setStickers(previous.stickers);
    setFilter(previous.filter);
    setFilterIntensity(previous.filterIntensity ?? 1.0);
    setAppliedBeatSync(previous.beatSync ? { ...previous.beatSync } : null);

    if (previous.clips.length > 0 && !previous.clips.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(previous.clips[0].id);
    }
  }, [history, currentSnapshot, selectedClipId]);

  const redo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    const current = currentSnapshot();

    setFuture((prev) => prev.slice(1));
    setHistory((prev) => [...prev, current]);

    setClips(next.clips);
    setAudioTrack(next.audioTrack);
    setOriginalAudioVolume(next.originalAudioVolume);
    setOriginalAudioMuted(next.originalAudioMuted);
    setTextOverlays(next.textOverlays);
    setStickers(next.stickers);
    setFilter(next.filter);
    setFilterIntensity(next.filterIntensity ?? 1.0);
    setAppliedBeatSync(next.beatSync ? { ...next.beatSync } : null);

    if (next.clips.length > 0 && !next.clips.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(next.clips[0].id);
    }
  }, [future, currentSnapshot, selectedClipId]);

  // Total duration in milliseconds
  const totalDurationMS = useMemo(() => {
    return clips.reduce((acc, clip) => {
      const effective = (clip.trimEndMS - clip.trimStartMS) / (clip.speed || 1);
      return acc + Math.max(0, effective);
    }, 0);
  }, [clips]);

  // Currently selected clip
  const selectedClip = useMemo(() => {
    return clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;
  }, [clips, selectedClipId]);

  // Determine which clip is active at current global playhead timestamp
  const activeTimelineInfo = useMemo(() => {
    let accumulatedMS = 0;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const speed = clip.speed || 1;
      const effectiveDuration = Math.max(0, (clip.trimEndMS - clip.trimStartMS) / speed);
      const clipEndGlobal = accumulatedMS + effectiveDuration;

      if (playheadMS >= accumulatedMS && (playheadMS < clipEndGlobal || i === clips.length - 1)) {
        const offsetIntoClip = (playheadMS - accumulatedMS) * speed;
        const localMS = clip.trimStartMS + offsetIntoClip;
        return {
          clip,
          clipIndex: i,
          localMS: Math.min(clip.trimEndMS, Math.max(clip.trimStartMS, localMS)),
          clipStartGlobalMS: accumulatedMS,
          clipEndGlobalMS: clipEndGlobal,
        };
      }
      accumulatedMS = clipEndGlobal;
    }

    return {
      clip: clips[0] ?? null,
      clipIndex: 0,
      localMS: 0,
      clipStartGlobalMS: 0,
      clipEndGlobalMS: 0,
    };
  }, [clips, playheadMS]);

  // Active text overlays at current playhead
  const activeTextOverlays = useMemo(() => {
    return textOverlays.filter(
      (t) => playheadMS >= t.startMS && playheadMS <= t.endMS
    );
  }, [textOverlays, playheadMS]);

  // Active stickers at current playhead
  const activeStickers = useMemo(() => {
    return stickers.filter(
      (s) => playheadMS >= s.startMS && playheadMS <= s.endMS
    );
  }, [stickers, playheadMS]);

  // Multi-clip editing actions
  const addClips = useCallback((newClips: EditorClip[]) => {
    pushHistory();
    setClips((prev) => {
      const next = [...prev, ...newClips];
      if (!selectedClipId && next[0]) {
        setSelectedClipId(next[0].id);
      }
      return next;
    });
  }, [pushHistory, selectedClipId]);

  const removeClip = useCallback((clipId: string) => {
    if (clips.length <= 1) return; // Keep at least one clip
    pushHistory();
    setClips((prev) => {
      const remaining = prev.filter((c) => c.id !== clipId);
      if (selectedClipId === clipId) {
        setSelectedClipId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  }, [clips.length, pushHistory, selectedClipId]);

  const selectClip = useCallback((clipId: string | null) => {
    setSelectedClipId(clipId);
  }, []);

  const reorderClips = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    pushHistory();
    setClips((prev) => {
      if (fromIndex >= prev.length || toIndex >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, item);
      return copy;
    });
  }, [pushHistory]);

  const trimClip = useCallback((clipId: string, startMS: number, endMS: number) => {
    pushHistory();
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        const validStart = Math.max(0, Math.min(startMS, c.durationMS - 100));
        const validEnd = Math.min(c.durationMS, Math.max(endMS, validStart + 100));
        return {
          ...c,
          trimStartMS: validStart,
          trimEndMS: validEnd,
        };
      })
    );
  }, [pushHistory]);

  const splitClip = useCallback((clipId: string, splitPositionGlobalMS?: number) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target) return;

    // Determine split point
    let localSplitMS = activeTimelineInfo.localMS;
    if (splitPositionGlobalMS !== undefined) {
      // Calculate from given global MS
      let accumulated = 0;
      for (const c of clips) {
        const dur = (c.trimEndMS - c.trimStartMS) / (c.speed || 1);
        if (c.id === clipId) {
          const offset = (splitPositionGlobalMS - accumulated) * (c.speed || 1);
          localSplitMS = c.trimStartMS + offset;
          break;
        }
        accumulated += dur;
      }
    }

    // Must be between trim boundaries with at least 500ms on each side
    if (localSplitMS <= target.trimStartMS + 500 || localSplitMS >= target.trimEndMS - 500) {
      return;
    }

    pushHistory();

    const clipA: EditorClip = {
      ...target,
      id: `${target.id}-part-a-${Date.now()}`,
      trimEndMS: localSplitMS,
    };

    const clipB: EditorClip = {
      ...target,
      id: `${target.id}-part-b-${Date.now()}`,
      trimStartMS: localSplitMS,
    };

    setClips((prev) => {
      const idx = prev.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      const copy = [...prev];
      copy.splice(idx, 1, clipA, clipB);
      return copy;
    });

    setSelectedClipId(clipB.id);
  }, [clips, activeTimelineInfo, pushHistory]);

  const setClipSpeed = useCallback((clipId: string, speed: number) => {
    pushHistory();
    setClips((prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, speed } : c))
    );
  }, [pushHistory]);

  const setClipVolume = useCallback((clipId: string, volume: number, isMuted: boolean) => {
    pushHistory();
    setClips((prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, volume, isMuted } : c))
    );
  }, [pushHistory]);

  // Audio track operations
  const preloadMusicTrack = useCallback((track: EditorAudioTrack | null) => {
    setAudioTrack(track);
    setBeatAnalysis(null);
    setAppliedBeatSync(null);
  }, []);

  const syncAudioTrackDuration = useCallback((endMS: number) => {
    setAudioTrack((prev) => {
      if (!prev) return null;
      const nextEndMS = Math.max(1000, Math.round(endMS));
      if (prev.endMS === nextEndMS) return prev;
      return {
        ...prev,
        startMS: 0,
        endMS: nextEndMS,
      };
    });
  }, []);

  const setMusicTrack = useCallback((track: EditorAudioTrack | null) => {
    pushHistory();
    setAudioTrack(track);
    setBeatAnalysis(null);
    setAppliedBeatSync(null);
  }, [pushHistory]);

  const updateMusicTrim = useCallback((startMS: number, endMS: number) => {
    pushHistory();
    setAudioTrack((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        startMS: Math.max(0, startMS),
        endMS: Math.max(startMS + 1000, endMS),
      };
    });
  }, [pushHistory]);

  const updateMusicTimeline = useCallback((startMS: number, endMS: number, offsetMS?: number) => {
    pushHistory();
    setAudioTrack((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        startMS: Math.max(0, Math.round(startMS)),
        endMS: Math.max(Math.round(startMS) + 1000, Math.round(endMS)),
        offsetMS: offsetMS !== undefined ? Math.max(0, Math.round(offsetMS)) : prev.offsetMS,
      };
    });
  }, [pushHistory]);

  const updateMusicVolume = useCallback((volume: number) => {
    pushHistory();
    setAudioTrack((prev) => (prev ? { ...prev, volume: Math.max(0, Math.min(1, volume)) } : null));
  }, [pushHistory]);

  const updateOriginalAudioVolume = useCallback((volume: number) => {
    pushHistory();
    setOriginalAudioVolume(Math.max(0, Math.min(1, volume)));
  }, [pushHistory]);

  const updateOriginalAudioMuted = useCallback((muted: boolean) => {
    pushHistory();
    setOriginalAudioMuted(muted);
  }, [pushHistory]);

  // Text overlay operations
  const addTextOverlay = useCallback((overlay: EditorTextOverlay) => {
    pushHistory();
    setTextOverlays((prev) => [...prev, overlay]);
  }, [pushHistory]);

  const updateTextOverlay = useCallback((id: string, updates: Partial<EditorTextOverlay>) => {
    pushHistory();
    setTextOverlays((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...updates } : t))
    );
  }, [pushHistory]);

  const removeTextOverlay = useCallback((id: string) => {
    pushHistory();
    setTextOverlays((prev) => prev.filter((t) => t.id !== id));
  }, [pushHistory]);

  // Sticker operations
  const addSticker = useCallback((sticker: EditorSticker) => {
    pushHistory();
    setStickers((prev) => [...prev, sticker]);
  }, [pushHistory]);

  const updateSticker = useCallback((id: string, updates: Partial<EditorSticker>) => {
    pushHistory();
    setStickers((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...updates } : s))
    );
  }, [pushHistory]);

  const removeSticker = useCallback((id: string) => {
    pushHistory();
    setStickers((prev) => prev.filter((s) => s.id !== id));
  }, [pushHistory]);

  // Filter operation
  const updateFilter = useCallback((newFilter: EditorFilterType) => {
    pushHistory();
    setFilter(newFilter);
  }, [pushHistory]);

  const updateFilterIntensity = useCallback((intensity: number) => {
    pushHistory();
    setFilterIntensity(Math.max(0, Math.min(1, intensity)));
  }, [pushHistory]);

  // Beat Synchronization operations
  const applyBeatSync = useCallback(
    (intensity: BeatSyncIntensity): boolean => {
      if (!beatAnalysis || beatAnalysis.beats.length === 0 || !audioTrack) {
        return false;
      }
      pushHistory();
      const synchronized = synchronizeClipsToBeats(
        clips,
        beatAnalysis.beats,
        audioTrack,
        intensity
      );
      setClips(synchronized);
      if (synchronized.length > 0) {
        setSelectedClipId(synchronized[0].id);
      }
      setAppliedBeatSync({
        intensity,
        appliedAt: Date.now(),
        bpm: beatAnalysis.bpm,
      });
      return true;
    },
    [beatAnalysis, audioTrack, clips, pushHistory]
  );

  const previewBeatSync = useCallback(
    (intensity: BeatSyncIntensity): EditorClip[] => {
      if (!beatAnalysis || beatAnalysis.beats.length === 0 || !audioTrack) {
        return clips;
      }
      return synchronizeClipsToBeats(
        clips,
        beatAnalysis.beats,
        audioTrack,
        intensity
      );
    },
    [beatAnalysis, audioTrack, clips]
  );

  const clearBeatSync = useCallback(() => {
    pushHistory();
    setAppliedBeatSync(null);
  }, [pushHistory]);

  // Load project manifest (from draft)
  const loadProject = useCallback((manifest: EditorProjectManifest) => {
    setClips(manifest.clips);
    setSelectedClipId(manifest.clips[0]?.id ?? null);
    setAudioTrack(manifest.audioTrack);
    setOriginalAudioVolume(manifest.originalAudioVolume);
    setOriginalAudioMuted(manifest.originalAudioMuted);
    setTextOverlays(manifest.textOverlays);
    setStickers(manifest.stickers);
    setFilter(manifest.filter);
    setFilterIntensity(manifest.filterIntensity ?? 1.0);
    setAppliedBeatSync(manifest.beatSync ? { ...manifest.beatSync } : null);
    setPlayheadMS(0);
    setHistory([]);
    setFuture([]);
  }, []);

  return {
    clips,
    selectedClipId,
    selectedClip,
    activeTool,
    setActiveTool,

    playheadMS,
    setPlayheadMS,
    isPlaying,
    setIsPlaying,

    totalDurationMS,
    activeTimelineInfo,

    audioTrack,
    originalAudioVolume,
    originalAudioMuted,

    textOverlays,
    activeTextOverlays,
    stickers,
    activeStickers,
    filter,
    filterIntensity,

    // Beat synchronization
    beatAnalysis,
    setBeatAnalysis,
    appliedBeatSync,
    applyBeatSync,
    previewBeatSync,
    clearBeatSync,

    canUndo: history.length > 0,
    canRedo: future.length > 0,
    undo,
    redo,

    addClips,
    removeClip,
    selectClip,
    reorderClips,
    trimClip,
    splitClip,
    setClipSpeed,
    setClipVolume,

    preloadMusicTrack,
    syncAudioTrackDuration,
    setMusicTrack,
    updateMusicTrim,
    updateMusicTimeline,
    updateMusicVolume,
    updateOriginalAudioVolume,
    updateOriginalAudioMuted,

    addTextOverlay,
    updateTextOverlay,
    removeTextOverlay,

    addSticker,
    updateSticker,
    removeSticker,

    updateFilter,
    updateFilterIntensity,
    loadProject,
  };
}

export type VideoEditorHandle = ReturnType<typeof useVideoEditor>;
