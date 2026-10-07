import { NativeModules } from "react-native";

/**
 * Returns true only if WebRTC native module is present in the current runtime.
 * In Expo Go or standard managed builds without custom native code,
 * WebRTCModule is null or undefined.
 */
export function isWebRTCSupported(): boolean {
  return Boolean(NativeModules && NativeModules.WebRTCModule != null);
}

/**
 * Safely registers LiveKit / WebRTC globals if native support exists.
 * Does nothing in Expo Go to prevent top-level "WebRTC native module not found" crash.
 */
export function registerLiveKitGlobals(): void {
  if (!isWebRTCSupported()) {
    console.warn(
      "[LiveKit] WebRTC native module not found. Skipping LiveKit globals registration (running in Expo Go or without WebRTC).",
    );
    return;
  }

  try {
    const { registerGlobals } = require("@livekit/react-native");
    registerGlobals();
  } catch (error) {
    console.warn("[LiveKit] Failed to register LiveKit globals:", error);
  }
}

/**
 * Starts audio session for live broadcasting if native WebRTC is available.
 */
export async function startLiveAudioSession(): Promise<void> {
  if (!isWebRTCSupported()) {
    throw new Error(
      "Live audio rooms require an Expo development build with WebRTC. It is not available in Expo Go.",
    );
  }

  try {
    const { AudioSession } = require("@livekit/react-native");
    await AudioSession.startAudioSession();
  } catch (error) {
    console.error("[LiveKit] Failed to start audio session:", error);
    throw error;
  }
}

/**
 * Stops audio session for live broadcasting if native WebRTC is available.
 */
export async function stopLiveAudioSession(): Promise<void> {
  if (!isWebRTCSupported()) {
    return;
  }

  try {
    const { AudioSession } = require("@livekit/react-native");
    await AudioSession.stopAudioSession();
  } catch (error) {
    console.warn("[LiveKit] Failed to stop audio session:", error);
  }
}
