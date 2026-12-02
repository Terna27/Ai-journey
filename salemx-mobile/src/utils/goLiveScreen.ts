export type HostManagementPanel = "live" | "upload" | "manage";

/**
 * Formats an ISO timestamp for compact, fast-scanning display on Go Live
 * cards across narrow and wide Android screens.
 */
export function formatBroadcastSchedule(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Computes the top status pill summary for Go Live so active broadcasts
 * are announced explicitly with a "Live" text label alongside color.
 */
export function resolveLiveHeaderSummary(params: {
  liveCount: number;
  upcomingCount: number;
}): {
  label: string;
  isLive: boolean;
  canJumpToUpcoming: boolean;
} {
  const liveCount = Math.max(0, Math.floor(params.liveCount));
  const upcomingCount = Math.max(0, Math.floor(params.upcomingCount));

  if (liveCount > 0) {
    return {
      label: liveCount === 1 ? "Live · 1" : `Live · ${liveCount}`,
      isLive: true,
      canJumpToUpcoming: false,
    };
  }

  if (upcomingCount > 0) {
    return {
      label: `${upcomingCount} upcoming`,
      isLive: false,
      canJumpToUpcoming: true,
    };
  }

  return {
    label: "Off air",
    isLive: false,
    canJumpToUpcoming: false,
  };
}

/**
 * Toggles an expandable host management panel open or closed.
 */
export function toggleHostPanel(
  current: HostManagementPanel | null,
  target: HostManagementPanel,
): HostManagementPanel | null {
  return current === target ? null : target;
}

/**
 * Formats an accessible summary for an active live broadcast card.
 */
export function formatLiveBroadcastAccessibilityLabel(params: {
  episodeTitle: string;
  podcastTitle: string;
}): string {
  return `Live: ${params.episodeTitle} hosted by ${params.podcastTitle}. Join live.`;
}

/**
 * Formats an accessible summary for an upcoming scheduled broadcast card.
 */
export function formatUpcomingBroadcastAccessibilityLabel(params: {
  episodeTitle: string;
  podcastTitle: string;
  scheduledStartAt: string;
}): string {
  return `Upcoming: ${params.episodeTitle} by ${params.podcastTitle}, scheduled for ${formatBroadcastSchedule(params.scheduledStartAt)}.`;
}
