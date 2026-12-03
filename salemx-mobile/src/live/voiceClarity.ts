import { NativeModules, Platform } from "react-native";

import type {
  VoiceClarityProcessor,
  VoiceClarityRuntimeAdapter,
} from "./voiceClarityCore";

export * from "./voiceClarityCore";

type NativeKrispModule = {
  initKrisp?: () => Promise<void>;
  connectKrisp?: () => boolean;
  disconnectKrisp?: () => boolean;
  authenticate?: (url: string, token: string) => boolean;
  isKrispEnabled?: () => boolean;
};

function getNativeKrispModule(): NativeKrispModule | null {
  return (NativeModules?.LKKrispNoiseFilterModule as NativeKrispModule | undefined) ?? null;
}

export function isVoiceClaritySupported(): boolean {
  if (Platform.OS === "web") {
    return false;
  }
  if (!NativeModules?.WebRTCModule) {
    return false;
  }
  const nativeModule = getNativeKrispModule();
  if (
    !nativeModule ||
    typeof nativeModule.initKrisp !== "function" ||
    typeof nativeModule.connectKrisp !== "function" ||
    typeof nativeModule.authenticate !== "function"
  ) {
    return false;
  }

  try {
    const pkg = require("@livekit/react-native-krisp-noise-filter") as {
      isKrispNoiseFilterSupported?: () => boolean;
      KrispNoiseFilter?: () => VoiceClarityProcessor;
    };
    return (
      typeof pkg.KrispNoiseFilter === "function" &&
      (typeof pkg.isKrispNoiseFilterSupported !== "function" ||
        pkg.isKrispNoiseFilterSupported())
    );
  } catch {
    return false;
  }
}

export function isNativeKrispEnabled(): boolean {
  const nativeModule = getNativeKrispModule();
  if (!nativeModule) {
    return false;
  }
  // @livekit/react-native-krisp-noise-filter@0.0.5 exposes `isKrispEnabled` in Kotlin
  // (while RNKrispWrapper references `isEnabled`), so read the native method safely.
  if (typeof nativeModule.isKrispEnabled === "function") {
    try {
      return Boolean(nativeModule.isKrispEnabled());
    } catch {
      return false;
    }
  }
  return false;
}

export function defaultVoiceClarityAdapter(): VoiceClarityRuntimeAdapter {
  return {
    isSupported: isVoiceClaritySupported,
    createProcessor: () => {
      const pkg = require("@livekit/react-native-krisp-noise-filter") as {
        KrispNoiseFilter: () => VoiceClarityProcessor;
      };
      return pkg.KrispNoiseFilter();
    },
    isNativeActive: isNativeKrispEnabled,
  };
}
