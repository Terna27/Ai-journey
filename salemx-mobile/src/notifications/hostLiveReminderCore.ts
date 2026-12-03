import type { RootStackParamList } from "../navigation/types";
import type { PodcastLiveDetails } from "../types/podcast";
import type { PodcastLiveBroadcast } from "../types/podcastLive";

export const HOST_REMINDER_TITLE = "It’s time to go live";
export const HOST_REMINDER_CHANNEL_ID = "live-host-reminders";
export const HOST_REMINDER_STORAGE_KEY = "salemx.host_live_reminders.v1";

export type HostReminderNotificationData = {
  type: "host_live_reminder";
  accountId: number;
  sessionId: string;
  episodeId: number;
  podcastId: number;
  episodeTitle: string;
  podcastTitle: string;
  artworkURL?: string;
};

export type StoredHostReminder = HostReminderNotificationData & {
  scheduledStartAt: string;
  notificationId: string;
};

export type ReminderSyncSession = {
  sessionId: string;
  episodeId: number;
  podcastId: number;
  episodeTitle: string;
  podcastTitle: string;
  artworkURL?: string;
  status: string;
  scheduledStartAt: string;
};

export type HostReminderAdapter = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  getPermissionStatus: () => Promise<"granted" | "denied" | "undetermined">;
  requestPermission: () => Promise<"granted" | "denied">;
  ensureChannel: () => Promise<void>;
  scheduleOneTimeNotification: (input: {
    title: string;
    body: string;
    date: Date;
    data: HostReminderNotificationData;
  }) => Promise<string>;
  cancelNotification: (notificationId: string) => Promise<void>;
  listScheduledNotificationIds: () => Promise<
    Array<{ identifier: string; data: unknown }>
  >;
  now?: () => number;
};

export function buildHostReminderBody(
  episodeTitle: string,
  podcastTitle?: string,
): string {
  const cleanEpisode = episodeTitle.trim() || "Your scheduled episode";
  const cleanPodcast = podcastTitle?.trim();
  if (cleanPodcast) {
    return `“${cleanEpisode}” on ${cleanPodcast} is scheduled to start now. Tap to open host setup.`;
  }
  return `“${cleanEpisode}” is scheduled to start now. Tap to open host setup.`;
}

function reminderKey(accountId: number, sessionId: string): string {
  return `${accountId}:${sessionId}`;
}

export function isHostReminderNotificationData(
  value: unknown,
): value is HostReminderNotificationData {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    candidate.type === "host_live_reminder" &&
    typeof candidate.accountId === "number" &&
    Number.isFinite(candidate.accountId) &&
    typeof candidate.sessionId === "string" &&
    candidate.sessionId.length > 0 &&
    typeof candidate.episodeId === "number" &&
    Number.isFinite(candidate.episodeId)
  );
}

async function readReminderMap(
  adapter: HostReminderAdapter,
): Promise<Record<string, StoredHostReminder>> {
  try {
    const raw = await adapter.getItem(HOST_REMINDER_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const result: Record<string, StoredHostReminder> = {};
    for (const [key, item] of Object.entries(parsed)) {
      if (
        item &&
        typeof item === "object" &&
        isHostReminderNotificationData(item) &&
        typeof (item as StoredHostReminder).scheduledStartAt === "string" &&
        typeof (item as StoredHostReminder).notificationId === "string"
      ) {
        result[key] = item as StoredHostReminder;
      }
    }
    return result;
  } catch {
    return {};
  }
}

async function writeReminderMap(
  map: Record<string, StoredHostReminder>,
  adapter: HostReminderAdapter,
): Promise<void> {
  await adapter.setItem(HOST_REMINDER_STORAGE_KEY, JSON.stringify(map));
}

async function cancelDuplicatesInOS(
  accountId: number,
  sessionId: string,
  episodeId: number,
  adapter: HostReminderAdapter,
): Promise<void> {
  try {
    const pending = await adapter.listScheduledNotificationIds();
    await Promise.all(
      pending
        .filter(({ data }) => {
          if (!isHostReminderNotificationData(data)) {
            return false;
          }
          return (
            data.accountId === accountId &&
            (data.sessionId === sessionId || data.episodeId === episodeId)
          );
        })
        .map(({ identifier }) => adapter.cancelNotification(identifier)),
    );
  } catch {
    // Best-effort duplicate cleanup in OS scheduler.
  }
}

export function reminderInputFromLiveDetails(
  details: PodcastLiveDetails | PodcastLiveBroadcast,
): ReminderSyncSession {
  return {
    sessionId: details.live_session.id,
    episodeId: details.episode.id,
    podcastId: details.podcast.id,
    episodeTitle: details.episode.title,
    podcastTitle: details.podcast.title,
    artworkURL: details.podcast.artwork_url || details.episode.artwork_url,
    status: details.live_session.status,
    scheduledStartAt: details.live_session.scheduled_start_at,
  };
}

export type ScheduleHostReminderResult =
  | { status: "scheduled"; notificationId: string; scheduledStartAt: string }
  | { status: "permission_denied" }
  | { status: "skipped_past_or_inactive" };

/**
 * Requests notification permission in context (when scheduling) and schedules
 * a single one-time reminder using the server-returned scheduled_start_at.
 * Replaces any prior reminder for the same account + live session/episode.
 */
export async function scheduleHostLiveReminderWithAdapter(params: {
  accountId: number | undefined | null;
  details: PodcastLiveDetails | PodcastLiveBroadcast;
  adapter: HostReminderAdapter;
}): Promise<ScheduleHostReminderResult> {
  const { accountId, details, adapter } = params;
  if (!accountId || accountId <= 0) {
    return { status: "skipped_past_or_inactive" };
  }

  const session = reminderInputFromLiveDetails(details);
  const startMs = Date.parse(session.scheduledStartAt);
  const nowMs = adapter.now ? adapter.now() : Date.now();

  if (
    session.status !== "SCHEDULED" ||
    !Number.isFinite(startMs) ||
    startMs <= nowMs
  ) {
    await cancelHostLiveReminderWithAdapter({
      accountId,
      sessionId: session.sessionId,
      episodeId: session.episodeId,
      adapter,
    });
    return { status: "skipped_past_or_inactive" };
  }

  const permission = await adapter.requestPermission();
  if (permission !== "granted") {
    await cancelHostLiveReminderWithAdapter({
      accountId,
      sessionId: session.sessionId,
      episodeId: session.episodeId,
      adapter,
    });
    return { status: "permission_denied" };
  }

  await adapter.ensureChannel();

  const map = await readReminderMap(adapter);
  for (const [key, existing] of Object.entries(map)) {
    if (
      existing.accountId === accountId &&
      (existing.sessionId === session.sessionId ||
        existing.episodeId === session.episodeId)
    ) {
      await adapter.cancelNotification(existing.notificationId);
      delete map[key];
    }
  }
  await cancelDuplicatesInOS(
    accountId,
    session.sessionId,
    session.episodeId,
    adapter,
  );

  const payload: HostReminderNotificationData = {
    type: "host_live_reminder",
    accountId,
    sessionId: session.sessionId,
    episodeId: session.episodeId,
    podcastId: session.podcastId,
    episodeTitle: session.episodeTitle,
    podcastTitle: session.podcastTitle,
    artworkURL: session.artworkURL,
  };

  const notificationId = await adapter.scheduleOneTimeNotification({
    title: HOST_REMINDER_TITLE,
    body: buildHostReminderBody(session.episodeTitle, session.podcastTitle),
    date: new Date(startMs),
    data: payload,
  });

  map[reminderKey(accountId, session.sessionId)] = {
    ...payload,
    scheduledStartAt: session.scheduledStartAt,
    notificationId,
  };
  await writeReminderMap(map, adapter);

  return {
    status: "scheduled",
    notificationId,
    scheduledStartAt: session.scheduledStartAt,
  };
}

/**
 * Cancels any pending host reminder for the given account and session/episode.
 */
export async function cancelHostLiveReminderWithAdapter(params: {
  accountId: number | undefined | null;
  sessionId?: string | null;
  episodeId?: number | null;
  adapter: HostReminderAdapter;
}): Promise<void> {
  const { accountId, sessionId, episodeId, adapter } = params;
  if (!accountId || accountId <= 0) {
    return;
  }

  const map = await readReminderMap(adapter);
  let changed = false;

  for (const [key, existing] of Object.entries(map)) {
    if (existing.accountId !== accountId) {
      continue;
    }

    const matchesSession = sessionId ? existing.sessionId === sessionId : false;
    const matchesEpisode =
      typeof episodeId === "number" ? existing.episodeId === episodeId : false;

    if (matchesSession || matchesEpisode) {
      await adapter.cancelNotification(existing.notificationId);
      delete map[key];
      changed = true;
    }
  }

  if (sessionId || typeof episodeId === "number") {
    await cancelDuplicatesInOS(
      accountId,
      sessionId ?? "",
      typeof episodeId === "number" ? episodeId : -1,
      adapter,
    );
  }

  if (changed) {
    await writeReminderMap(map, adapter);
  }
}

/**
 * Reconciles locally stored pending reminders against synced scheduled sessions.
 */
export async function reconcileHostLiveRemindersWithAdapter(params: {
  accountId: number | undefined | null;
  syncedPodcastIds: number[];
  sessions: ReminderSyncSession[];
  adapter: HostReminderAdapter;
}): Promise<void> {
  const { accountId, syncedPodcastIds, sessions, adapter } = params;
  if (!accountId || accountId <= 0) {
    return;
  }

  const nowMs = adapter.now ? adapter.now() : Date.now();
  const syncedPodcastSet = new Set(syncedPodcastIds);
  const map = await readReminderMap(adapter);
  let osScheduled: Array<{ identifier: string; data: unknown }> = [];
  try {
    osScheduled = await adapter.listScheduledNotificationIds();
  } catch {
    osScheduled = [];
  }
  const osIds = new Set(osScheduled.map((item) => item.identifier));

  const sessionByKey = new Map<string, ReminderSyncSession>();
  for (const s of sessions) {
    sessionByKey.set(reminderKey(accountId, s.sessionId), s);
  }

  let changed = false;

  for (const [key, existing] of Object.entries(map)) {
    if (existing.accountId !== accountId) {
      continue;
    }

    const existingStartMs = Date.parse(existing.scheduledStartAt);
    const matching = sessionByKey.get(key);

    const expired = !Number.isFinite(existingStartMs) || existingStartMs <= nowMs;
    const removedInSyncedPodcast =
      syncedPodcastSet.has(existing.podcastId) &&
      (!matching || matching.status !== "SCHEDULED");
    const nonScheduledMatch = matching && matching.status !== "SCHEDULED";

    if (expired || removedInSyncedPodcast || nonScheduledMatch) {
      await adapter.cancelNotification(existing.notificationId);
      delete map[key];
      changed = true;
    }
  }

  const permissionStatus = await adapter.getPermissionStatus();
  if (permissionStatus === "granted") {
    await adapter.ensureChannel();

    for (const s of sessions) {
      if (s.status !== "SCHEDULED") {
        continue;
      }

      const startMs = Date.parse(s.scheduledStartAt);
      if (!Number.isFinite(startMs) || startMs <= nowMs) {
        continue;
      }

      const key = reminderKey(accountId, s.sessionId);
      const existing = map[key];
      const alreadyMatches =
        existing &&
        existing.scheduledStartAt === s.scheduledStartAt &&
        existing.episodeTitle === s.episodeTitle &&
        osIds.has(existing.notificationId);

      if (alreadyMatches) {
        continue;
      }

      if (existing) {
        await adapter.cancelNotification(existing.notificationId);
        delete map[key];
      }
      await cancelDuplicatesInOS(accountId, s.sessionId, s.episodeId, adapter);

      const payload: HostReminderNotificationData = {
        type: "host_live_reminder",
        accountId,
        sessionId: s.sessionId,
        episodeId: s.episodeId,
        podcastId: s.podcastId,
        episodeTitle: s.episodeTitle,
        podcastTitle: s.podcastTitle,
        artworkURL: s.artworkURL,
      };

      const notificationId = await adapter.scheduleOneTimeNotification({
        title: HOST_REMINDER_TITLE,
        body: buildHostReminderBody(s.episodeTitle, s.podcastTitle),
        date: new Date(startMs),
        data: payload,
      });

      map[key] = {
        ...payload,
        scheduledStartAt: s.scheduledStartAt,
        notificationId,
      };
      changed = true;
    }
  }

  if (changed) {
    await writeReminderMap(map, adapter);
  }
}

export type HostReminderTapResolution =
  | {
      kind: "open_host_setup";
      params: RootStackParamList["LiveRoom"];
    }
  | {
      kind: "ignore";
    }
  | {
      kind: "unavailable";
      reason: "account_mismatch" | "cancelled_or_ended" | "ownership_failed";
      message: string;
    };

/**
 * Validates a tapped host reminder notification on cold or warm start,
 * confirms with the backend that the session still belongs to the signed-in
 * host and is active/scheduled, and produces host-mode LiveRoom params
 * without turning on the microphone.
 */
export async function resolveHostReminderTapTargetWithAdapter(params: {
  data: unknown;
  signedInUserId: number | undefined | null;
  fetchOwnedLive: (episodeID: number) => Promise<PodcastLiveDetails>;
  adapter: HostReminderAdapter;
}): Promise<HostReminderTapResolution> {
  const { data, signedInUserId, fetchOwnedLive, adapter } = params;

  if (!isHostReminderNotificationData(data)) {
    return { kind: "ignore" };
  }

  if (!signedInUserId || signedInUserId !== data.accountId) {
    return {
      kind: "unavailable",
      reason: "account_mismatch",
      message: "This live reminder belongs to a different Salem-X account.",
    };
  }

  try {
    const details = await fetchOwnedLive(data.episodeId);
    if (
      details.podcast.owner_user_id !== signedInUserId ||
      details.live_session.id !== data.sessionId
    ) {
      await cancelHostLiveReminderWithAdapter({
        accountId: signedInUserId,
        sessionId: data.sessionId,
        episodeId: data.episodeId,
        adapter,
      });
      return {
        kind: "unavailable",
        reason: "ownership_failed",
        message: "This live session is no longer associated with your host account.",
      };
    }

    if (
      details.live_session.status !== "SCHEDULED" &&
      details.live_session.status !== "LIVE"
    ) {
      await cancelHostLiveReminderWithAdapter({
        accountId: signedInUserId,
        sessionId: data.sessionId,
        episodeId: data.episodeId,
        adapter,
      });
      return {
        kind: "unavailable",
        reason: "cancelled_or_ended",
        message: "This scheduled broadcast has already ended or been cancelled.",
      };
    }

    return {
      kind: "open_host_setup",
      params: {
        mode: "host",
        sessionID: details.live_session.id,
        episodeID: details.episode.id,
        episodeTitle: details.episode.title,
        podcastTitle: details.podcast.title,
        artworkURL: details.podcast.artwork_url || details.episode.artwork_url,
        sessionStatus:
          details.live_session.status === "LIVE" ? "LIVE" : "SCHEDULED",
      },
    };
  } catch {
    return {
      kind: "unavailable",
      reason: "ownership_failed",
      message: "Could not verify ownership of the scheduled live session.",
    };
  }
}
