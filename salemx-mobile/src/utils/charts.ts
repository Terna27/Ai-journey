import type {
  ChartArtistEntry,
  ChartSongEntry,
  ChartsResult,
} from "../types/charts";

export const GOLD_CROWN_COLOR = "#F5B82E";
export const GOLD_CROWN_SURFACE = "rgba(245, 184, 46, 0.16)";
export const GOLD_CROWN_BORDER = "rgba(245, 184, 46, 0.45)";

export const DEFAULT_CHARTS_SCOPE_LABEL =
  "Signed-in music streams over the past 7 days";

export function isNumberOneRank(rank: number): boolean {
  return rank === 1;
}

export function formatStreamCount(count: number): string {
  const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const formatted = safe.toLocaleString("en-US");
  return safe === 1 ? `${formatted} stream` : `${formatted} streams`;
}

export function formatListeningDuration(ms: number): string {
  const safeMS = Number.isFinite(ms) ? Math.max(0, Math.floor(ms)) : 0;
  const totalSeconds = Math.floor(safeMS / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${seconds}s`;
}

export function formatChartsAsOf(asOfISO: string): string {
  if (!asOfISO) {
    return "";
  }
  const date = new Date(asOfISO);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  try {
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString();
  }
}

export function buildChartRankAccessibilityLabel(
  rank: number,
  subject: string,
  streamCount: number,
  totalListenedMS: number,
): string {
  const rankLabel = isNumberOneRank(rank) ? "Number one" : `Rank ${rank}`;
  return `${rankLabel}, ${subject}, ${formatStreamCount(streamCount)}, ${formatListeningDuration(totalListenedMS)} listened`;
}

export function normalizeChartsResult(
  payload: Partial<ChartsResult> | null | undefined,
): ChartsResult {
  const topSongs = Array.isArray(payload?.top_songs) ? payload.top_songs : [];
  const topArtists = Array.isArray(payload?.top_artists)
    ? payload.top_artists
    : [];

  return {
    as_of: typeof payload?.as_of === "string" ? payload.as_of : "",
    window_start:
      typeof payload?.window_start === "string" ? payload.window_start : "",
    window_end:
      typeof payload?.window_end === "string" ? payload.window_end : "",
    window_days:
      typeof payload?.window_days === "number" && payload.window_days > 0
        ? payload.window_days
        : 7,
    scope_label:
      typeof payload?.scope_label === "string" && payload.scope_label.trim()
        ? payload.scope_label.trim()
        : DEFAULT_CHARTS_SCOPE_LABEL,
    top_songs: topSongs,
    top_artists: topArtists,
  };
}

export function compareChartMetrics(
  a: { stream_count: number; total_listened_ms: number; id: number },
  b: { stream_count: number; total_listened_ms: number; id: number },
): number {
  if (b.stream_count !== a.stream_count) {
    return b.stream_count - a.stream_count;
  }
  if (b.total_listened_ms !== a.total_listened_ms) {
    return b.total_listened_ms - a.total_listened_ms;
  }
  return a.id - b.id;
}

export function rankChartSongs(entries: ChartSongEntry[]): ChartSongEntry[] {
  return [...entries]
    .filter((entry) => entry.stream_count > 0)
    .sort((a, b) =>
      compareChartMetrics(
        {
          stream_count: a.stream_count,
          total_listened_ms: a.total_listened_ms,
          id: a.track.id,
        },
        {
          stream_count: b.stream_count,
          total_listened_ms: b.total_listened_ms,
          id: b.track.id,
        },
      ),
    )
    .map((entry, index) => ({
      ...entry,
      rank: index + 1,
    }));
}

export function rankChartArtists(
  entries: ChartArtistEntry[],
): ChartArtistEntry[] {
  return [...entries]
    .filter((entry) => entry.stream_count > 0)
    .sort((a, b) =>
      compareChartMetrics(
        {
          stream_count: a.stream_count,
          total_listened_ms: a.total_listened_ms,
          id: a.artist.id,
        },
        {
          stream_count: b.stream_count,
          total_listened_ms: b.total_listened_ms,
          id: b.artist.id,
        },
      ),
    )
    .map((entry, index) => ({
      ...entry,
      rank: index + 1,
    }));
}
