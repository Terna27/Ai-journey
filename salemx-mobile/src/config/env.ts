function resolveApiUrl(raw?: string): string {
  const fallback = "https://salemx.onrender.com";
  let url = raw?.trim() || fallback;
  url = url.replace(/\/+$/, "");
  if (url.endsWith("/api/v1")) {
    url = url.slice(0, -"/api/v1".length);
  }
  return url.replace(/\/+$/, "");
}

export const env = {
  apiUrl: resolveApiUrl(process.env.EXPO_PUBLIC_API_URL),
} as const;
