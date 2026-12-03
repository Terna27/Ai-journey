import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { PodcastLiveDetails } from "../types/podcast";
import type { PodcastLiveBroadcast } from "../types/podcastLive";
import {
  HOST_REMINDER_CHANNEL_ID,
  cancelHostLiveReminderWithAdapter,
  reconcileHostLiveRemindersWithAdapter,
  resolveHostReminderTapTargetWithAdapter,
  scheduleHostLiveReminderWithAdapter,
  type HostReminderAdapter,
  type HostReminderTapResolution,
  type ReminderSyncSession,
  type ScheduleHostReminderResult,
} from "./hostLiveReminderCore";

export * from "./hostLiveReminderCore";

let notificationInfraConfigured = false;

/**
 * Configures foreground notification presentation and the Android high-importance
 * channel for Go Live host reminders. Safe to call multiple times.
 */
export function configureHostReminderNotifications(): void {
  if (notificationInfraConfigured) {
    return;
  }
  notificationInfraConfigured = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidReminderChannel(): Promise<void> {
  if (Platform.OS !== "android") {
    return;
  }

  await Notifications.setNotificationChannelAsync(HOST_REMINDER_CHANNEL_ID, {
    name: "Go Live host reminders",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 200, 250],
    sound: "default",
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

function mapPermissionStatus(
  settings: Notifications.NotificationPermissionsStatus,
): "granted" | "denied" | "undetermined" {
  if (
    settings.granted ||
    settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
  ) {
    return "granted";
  }

  if (settings.canAskAgain === false || settings.status === "denied") {
    return "denied";
  }

  return "undetermined";
}

export function createExpoHostReminderAdapter(): HostReminderAdapter {
  return {
    getItem: (key) => AsyncStorage.getItem(key),
    setItem: (key, value) => AsyncStorage.setItem(key, value),
    getPermissionStatus: async () =>
      mapPermissionStatus(await Notifications.getPermissionsAsync()),
    requestPermission: async () => {
      const current = mapPermissionStatus(
        await Notifications.getPermissionsAsync(),
      );
      if (current === "granted") {
        return "granted";
      }

      const next = mapPermissionStatus(
        await Notifications.requestPermissionsAsync({
          ios: {
            allowAlert: true,
            allowSound: true,
          },
        }),
      );
      return next === "granted" ? "granted" : "denied";
    },
    ensureChannel: ensureAndroidReminderChannel,
    scheduleOneTimeNotification: async ({ title, body, date, data }) =>
      Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: "default",
          data,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date,
          channelId: HOST_REMINDER_CHANNEL_ID,
        },
      }),
    cancelNotification: (id) =>
      Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined),
    listScheduledNotificationIds: async () => {
      const scheduled =
        await Notifications.getAllScheduledNotificationsAsync();
      return scheduled.map((item) => ({
        identifier: item.identifier,
        data: item.content.data,
      }));
    },
    now: () => Date.now(),
  };
}

const defaultAdapter = createExpoHostReminderAdapter();

export function scheduleHostLiveReminder(params: {
  accountId: number | undefined | null;
  details: PodcastLiveDetails | PodcastLiveBroadcast;
  adapter?: HostReminderAdapter;
}): Promise<ScheduleHostReminderResult> {
  return scheduleHostLiveReminderWithAdapter({
    ...params,
    adapter: params.adapter ?? defaultAdapter,
  });
}

export function cancelHostLiveReminder(params: {
  accountId: number | undefined | null;
  sessionId?: string | null;
  episodeId?: number | null;
  adapter?: HostReminderAdapter;
}): Promise<void> {
  return cancelHostLiveReminderWithAdapter({
    ...params,
    adapter: params.adapter ?? defaultAdapter,
  });
}

export function reconcileHostLiveReminders(params: {
  accountId: number | undefined | null;
  syncedPodcastIds: number[];
  sessions: ReminderSyncSession[];
  adapter?: HostReminderAdapter;
}): Promise<void> {
  return reconcileHostLiveRemindersWithAdapter({
    ...params,
    adapter: params.adapter ?? defaultAdapter,
  });
}

export function resolveHostReminderTapTarget(params: {
  data: unknown;
  signedInUserId: number | undefined | null;
  fetchOwnedLive: (episodeID: number) => Promise<PodcastLiveDetails>;
  adapter?: HostReminderAdapter;
}): Promise<HostReminderTapResolution> {
  return resolveHostReminderTapTargetWithAdapter({
    ...params,
    adapter: params.adapter ?? defaultAdapter,
  });
}
