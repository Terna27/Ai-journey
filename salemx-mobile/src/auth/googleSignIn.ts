import {
  GoogleSignin,
  statusCodes,
} from "@react-native-google-signin/google-signin";

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? "";

let configured = false;

export function configureGoogleSignIn() {
  if (configured) {
    return;
  }

  if (!webClientId) {
    throw new Error("Google sign-in is not configured.");
  }

  GoogleSignin.configure({
    webClientId,
    offlineAccess: false,
  });

  configured = true;
}

export async function getGoogleIDToken() {
  configureGoogleSignIn();

  await GoogleSignin.hasPlayServices({
    showPlayServicesUpdateDialog: true,
  });

  const response = await GoogleSignin.signIn();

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

  return code === statusCodes.SIGN_IN_CANCELLED;
}

export function getGoogleSignInErrorMessage(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String((error as { code?: unknown }).code ?? "");

    if (code === statusCodes.IN_PROGRESS) {
      return "Google sign-in is already in progress.";
    }

    if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return "Google Play Services is unavailable or needs updating.";
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Unable to continue with Google.";
}
