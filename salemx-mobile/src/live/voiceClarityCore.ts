import type { Room, TrackProcessor } from "livekit-client";

export type VoiceClarityStatus =
  | "off"
  | "starting"
  | "active"
  | "fallback"
  | "unsupported";

export type VoiceClarityState = {
  supported: boolean;
  requested: boolean;
  active: boolean;
  status: VoiceClarityStatus;
  error: string | null;
};

export interface VoiceClarityProcessor extends TrackProcessor<any, any> {
  setEnabled(enable: boolean): Promise<boolean>;
  onPublish(room: Room): Promise<void>;
  destroy(): Promise<void>;
}

export type VoiceClarityRuntimeAdapter = {
  isSupported: () => boolean;
  createProcessor: () => VoiceClarityProcessor;
  isNativeActive: () => boolean;
};

export type VoiceClarityLocalTrack = {
  setProcessor?: (processor: VoiceClarityProcessor) => Promise<void>;
  getProcessor?: () => VoiceClarityProcessor | undefined;
};

export const KRISP_AUTH_POLL_INTERVAL_MS = 100;
export const KRISP_AUTH_TIMEOUT_MS = 4000;

export async function waitForNativeKrispActivation(
  isNativeActive: () => boolean,
  shouldContinue: () => boolean,
  timeoutMs = KRISP_AUTH_TIMEOUT_MS,
  pollIntervalMs = KRISP_AUTH_POLL_INTERVAL_MS,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (shouldContinue()) {
    if (isNativeActive()) {
      return true;
    }
    if (Date.now() >= deadline) {
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }
  return false;
}

export function buildVoiceClarityState(
  overrides: Partial<VoiceClarityState> & {
    supported: boolean;
    requested: boolean;
  },
): VoiceClarityState {
  if (!overrides.supported) {
    return {
      supported: false,
      requested: false,
      active: false,
      status: "unsupported",
      error: overrides.error ?? null,
    };
  }

  return {
    supported: true,
    requested: overrides.requested,
    active: Boolean(overrides.active),
    status: overrides.status ?? (overrides.requested ? "starting" : "off"),
    error: overrides.error ?? null,
  };
}

export function resolveVoiceClarityBadge(
  state: VoiceClarityState,
  connected: boolean,
) {
  if (!state.supported) {
    return {
      label: "Unavailable",
      tone: "muted" as const,
      helper:
        "Voice Clarity requires the native build filter. Using standard microphone audio.",
    };
  }

  if (state.status === "active" && state.active) {
    return {
      label: "Active",
      tone: "active" as const,
      helper: "Filtering background fan and room noise on your outbound voice.",
    };
  }

  if (state.status === "starting") {
    return {
      label: "Starting…",
      tone: "pending" as const,
      helper: "Enabling Voice Clarity on your microphone track…",
    };
  }

  if (state.status === "fallback") {
    return {
      label: "Standard fallback",
      tone: "warning" as const,
      helper:
        state.error ||
        "Voice Clarity could not start. Using standard microphone audio.",
    };
  }

  if (state.requested && !connected) {
    return {
      label: "Ready",
      tone: "pending" as const,
      helper: "Voice Clarity will start once your microphone connects.",
    };
  }

  return {
    label: "Off",
    tone: "muted" as const,
    helper: "Recommended for spoken broadcasts in noisy rooms or near fans.",
  };
}

export class VoiceClarityController {
  private adapter: VoiceClarityRuntimeAdapter;
  private processor: VoiceClarityProcessor | null = null;
  private requested = false;
  private generation = 0;
  private state: VoiceClarityState;
  private onChanged: ((state: VoiceClarityState) => void) | null = null;
  private inFlight: {
    room: Room;
    generation: number;
    track: VoiceClarityLocalTrack;
    promise: Promise<VoiceClarityState>;
  } | null = null;

  constructor(adapter: VoiceClarityRuntimeAdapter) {
    this.adapter = adapter;
    const supported = this.adapter.isSupported();
    this.state = buildVoiceClarityState({
      supported,
      requested: false,
      active: false,
      status: supported ? "off" : "unsupported",
    });
  }

  getState(): VoiceClarityState {
    return this.state;
  }

  isRequested(): boolean {
    return this.requested;
  }

  setListener(callback: ((state: VoiceClarityState) => void) | null) {
    this.onChanged = callback;
    const current = buildVoiceClarityState({
      supported: this.adapter.isSupported(),
      requested: this.requested,
      active: this.state.active,
      status: this.adapter.isSupported() ? this.state.status : "unsupported",
      error: this.state.error,
    });
    this.emit(current);
  }

  private emit(next: VoiceClarityState) {
    this.state = next;
    this.onChanged?.(next);
  }

  async setEnabled(
    enabled: boolean,
    room: Room | null,
    track?: VoiceClarityLocalTrack,
    isRoomCurrent?: () => boolean,
  ): Promise<VoiceClarityState> {
    if (!this.adapter.isSupported()) {
      this.requested = false;
      const unsupported = buildVoiceClarityState({
        supported: false,
        requested: false,
      });
      this.emit(unsupported);
      return unsupported;
    }

    this.requested = enabled;
    const generation = ++this.generation;

    if (!enabled) {
      this.inFlight = null;
      await this.disableSafely();
      if (generation !== this.generation) {
        return this.state;
      }
      const offState = buildVoiceClarityState({
        supported: true,
        requested: false,
        active: false,
        status: "off",
      });
      this.emit(offState);
      return offState;
    }

    if (!room || !track || typeof track.setProcessor !== "function") {
      const pending = buildVoiceClarityState({
        supported: true,
        requested: true,
        active: false,
        status: "off",
      });
      this.emit(pending);
      return pending;
    }

    return this.applyToTrack(room, track, isRoomCurrent ?? (() => true), generation);
  }

  async applyToTrack(
    room: Room,
    track: VoiceClarityLocalTrack,
    isRoomCurrent: () => boolean,
    generation = this.generation,
  ): Promise<VoiceClarityState> {
    if (!this.requested) {
      return this.state;
    }
    if (!this.adapter.isSupported()) {
      this.requested = false;
      const unsupported = buildVoiceClarityState({
        supported: false,
        requested: false,
      });
      this.emit(unsupported);
      return unsupported;
    }
    const setProcessor = track.setProcessor;
    if (typeof setProcessor !== "function") {
      return this.state;
    }

    if (
      this.inFlight &&
      this.inFlight.room === room &&
      this.inFlight.generation === generation &&
      this.inFlight.track === track
    ) {
      return this.inFlight.promise;
    }

    const work = (async (): Promise<VoiceClarityState> => {
      this.emit(
        buildVoiceClarityState({
          supported: true,
          requested: true,
          active: false,
          status: "starting",
        }),
      );

      try {
        const processor = this.processor ?? this.adapter.createProcessor();
        this.processor = processor;

        if (track.getProcessor?.() !== processor) {
          await setProcessor.call(track, processor);
        }
        if (!isRoomCurrent() || generation !== this.generation || !this.requested) {
          return this.state;
        }

        await processor.onPublish(room);
        const enabled = await processor.setEnabled(true);
        if (!enabled) {
          throw new Error("Voice Clarity failed to start on this microphone track.");
        }

        const nativeReady = await waitForNativeKrispActivation(
          () => this.adapter.isNativeActive(),
          () => isRoomCurrent() && generation === this.generation && this.requested,
        );

        if (!isRoomCurrent() || generation !== this.generation || !this.requested) {
          return this.state;
        }
        if (!nativeReady) {
          throw new Error(
            "Voice Clarity could not verify LiveKit noise filter activation.",
          );
        }

        const activeState = buildVoiceClarityState({
          supported: true,
          requested: true,
          active: true,
          status: "active",
        });
        this.emit(activeState);
        return activeState;
      } catch (error) {
        await this.disableSafely();
        if (generation !== this.generation) {
          return this.state;
        }
        const fallback = buildVoiceClarityState({
          supported: true,
          requested: true,
          active: false,
          status: "fallback",
          error:
            error instanceof Error && error.message
              ? error.message
              : "Using standard microphone audio.",
        });
        this.emit(fallback);
        return fallback;
      } finally {
        if (this.inFlight?.generation === generation) {
          this.inFlight = null;
        }
      }
    })();

    this.inFlight = {
      room,
      generation,
      track,
      promise: work,
    };
    return work;
  }

  async disableSafely() {
    if (!this.processor) {
      return;
    }
    try {
      // Keep the processor attached rather than calling track.stopProcessor(),
      // because livekit-client internalStopProcessor stops processedTrack (the live mic).
      await this.processor.setEnabled(false);
    } catch {
      // Keep standard WebRTC audio processing active.
    }
  }

  async handleDisconnected() {
    this.generation += 1;
    this.inFlight = null;
    await this.disableSafely();
    const reset = buildVoiceClarityState({
      supported: this.adapter.isSupported(),
      requested: this.requested,
      active: false,
      status: this.adapter.isSupported() ? "off" : "unsupported",
    });
    this.emit(reset);
  }

  async destroy() {
    this.generation += 1;
    this.inFlight = null;
    const processor = this.processor;
    this.processor = null;
    if (processor) {
      try {
        await processor.setEnabled(false);
      } catch {
        // Ignore cleanup failure.
      }
      try {
        await processor.destroy();
      } catch {
        // Ignore cleanup failure.
      }
    }
    const cb = this.onChanged;
    this.onChanged = null;
    const reset = buildVoiceClarityState({
      supported: this.adapter.isSupported(),
      requested: this.requested,
      active: false,
      status: this.adapter.isSupported() ? "off" : "unsupported",
    });
    this.state = reset;
    cb?.(reset);
  }
}
