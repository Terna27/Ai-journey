import { NativeModules, Platform } from "react-native";

type ReelTrimmer = { trim(uri: string, startMS: number, endMS: number): Promise<string> };

export async function trimReelVideo(uri: string, startMS: number, endMS: number): Promise<string> {
  if (Platform.OS !== "android") throw new Error("Video trimming is currently available on Android only.");
  const trimmer = NativeModules.SalemxReelTrimmer as ReelTrimmer | undefined;
  if (!trimmer) throw new Error("Video trimmer is not installed in this app build. Rebuild the Android app.");
  if (!Number.isFinite(startMS) || !Number.isFinite(endMS) || startMS < 0 || endMS <= startMS || endMS - startMS > 180000) {
    throw new Error("Choose a valid trim range of up to 3 minutes.");
  }
  return trimmer.trim(uri, startMS, endMS);
}
