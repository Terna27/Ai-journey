const rawApiUrl =
  process.env.EXPO_PUBLIC_API_URL?.trim() ||
  "http://10.0.47.231:8080";

export const env = {
  apiUrl: rawApiUrl.replace(/\/+$/, ""),
} as const;
