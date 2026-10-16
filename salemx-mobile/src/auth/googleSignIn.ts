import { TurboModuleRegistry } from "react-native";

const webClientId =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ||
  "1004785634358-psei30f2bs60313r943ol3gd318mk6q4.apps.googleusercontent.com";

let configured = false;

export function isGoogleSignInAvailable(): boolean {
  try {
    return TurboModuleRegistry.get("RNGoogleSignin") != null;
  } catch {
    return false;
  }
}

function getGoogleSignin() {
  if (!isGoogleSignInAvailable()) {
    return null;
  }

  try {
    const {
      GoogleSignin,
      statusCodes,
    } = require("@react-native-google-signin/google-signin");
    return { GoogleSignin, statusCodes };
  } catch {
    return null;
  }
}

export function configureGoogleSignIn() {
  if (configured) {
    return;
  }

  if (!webClientId) {
    throw new Error("Google sign-in is not configured.");
  }

  const mod = getGoogleSignin();
  if (!mod) {
    throw new Error(
      "Google sign-in requires an Expo development build. It is not supported in Expo Go.",
    );
  }

  mod.GoogleSignin.configure({
    webClientId,
    offlineAccess: false,
  });

  configured = true;
}

export async function getGoogleIDToken(options?: {
  promptAccountSelection?: boolean;
}) {
  configureGoogleSignIn();

  const mod = getGoogleSignin();
  if (!mod) {
    throw new Error(
      "Google sign-in requires an Expo development build. It is not supported in Expo Go.",
    );
  }

  await mod.GoogleSignin.hasPlayServices({
    showPlayServicesUpdateDialog: true,
  });

  if (options?.promptAccountSelection) {
    try {
      await mod.GoogleSignin.signOut();
    } catch {
      // Ignore if no active Google session was signed in.
    }
  }

  const response = await mod.GoogleSignin.signIn();

  const idToken = response.data?.idToken ?? null;

  if (!idToken) {
    throw new Error("Google did not return an identity token.");
  }

  return idToken;
}

export function isGoogleSignInCancelled(error: unknown) {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }

  const code = String((error as { code?: unknown }).code ?? "");
  const mod = getGoogleSignin();
  const cancelCode = mod?.statusCodes?.SIGN_IN_CANCELLED ?? "12501";

  return code === cancelCode;
}

export function getGoogleSignInErrorMessage(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String((error as { code?: unknown }).code ?? "");
    const mod = getGoogleSignin();

    if (mod && code === mod.statusCodes.IN_PROGRESS) {
      return "Google sign-in is already in progress.";
    }

    if (mod && code === mod.statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return "Google Play Services is unavailable or needs updating.";
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Unable to continue with Google.";
}
