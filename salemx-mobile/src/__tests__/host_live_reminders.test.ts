import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  HOST_REMINDER_TITLE,
  cancelHostLiveReminderWithAdapter,
  reconcileHostLiveRemindersWithAdapter,
  resolveHostReminderTapTargetWithAdapter,
  scheduleHostLiveReminderWithAdapter,
  type HostReminderAdapter,
  type HostReminderNotificationData,
} from "../notifications/hostLiveReminderCore.ts";
import type { PodcastLiveDetails } from "../types/podcast.ts";

function makeAdapter(options?: {
  permission?: "granted" | "denied" | "undetermined";
  nowMs?: number;
}) {
  const storage = new Map<string, string>();
  const scheduled = new Map<
    string,
    {
      title: string;
      body: string;
      date: Date;
      data: HostReminderNotificationData;
    }
  >();
  let nextId = 1;
  let permissionState = options?.permission ?? "granted";
  let requestCalls = 0;
  const cancelledIds: string[] = [];

  const adapter: HostReminderAdapter = {
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => {
      storage.set(key, value);
    },
    getPermissionStatus: async () => permissionState,
    requestPermission: async () => {
      requestCalls += 1;
      return permissionState === "granted" ? "granted" : "denied";
    },
    ensureChannel: async () => undefined,
    scheduleOneTimeNotification: async (input) => {
      const id = `notif-${nextId++}`;
      scheduled.set(id, input);
      return id;
    },
    cancelNotification: async (id) => {
      cancelledIds.push(id);
      scheduled.delete(id);
    },
    listScheduledNotificationIds: async () =>
      Array.from(scheduled.entries()).map(([identifier, item]) => ({
        identifier,
        data: item.data,
      })),
    now: () => options?.nowMs ?? 1_800_000_000_000,
  };

  return {
    adapter,
    scheduled,
    cancelledIds,
    setPermission: (next: "granted" | "denied" | "undetermined") => {
      permissionState = next;
    },
    getRequestCalls: () => requestCalls,
  };
}

function makeDetails(overrides?: {
  ownerUserId?: number;
  podcastId?: number;
  episodeId?: number;
  episodeTitle?: string;
  sessionId?: string;
  status?: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";
  scheduledStartAt?: string;
}): PodcastLiveDetails {
  const scheduledStartAt =
    overrides?.scheduledStartAt ?? "2027-01-15T18:30:00.000Z";
  return {
    podcast: {
      id: overrides?.podcastId ?? 11,
      owner_user_id: overrides?.ownerUserId ?? 101,
      title: "Midnight Frequencies",
      slug: "midnight-frequencies",
      description: "Live show",
      category: "Music",
      artwork_url: "https://media.salemx.com.ng/art.jpg",
      status: "PUBLISHED",
      is_explicit: false,
      published_at: "2026-01-01T00:00:00Z",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    episode: {
      id: overrides?.episodeId ?? 202,
      podcast_id: overrides?.podcastId ?? 11,
      title: overrides?.episodeTitle ?? "Acoustic Rooftop Session",
      slug: "acoustic-rooftop-session",
      description: "",
      season_number: 1,
      episode_number: 1,
      episode_type: "FULL",
      audio_url: "",
      artwork_url: "",
      duration_ms: 0,
      status: "SCHEDULED",
      is_explicit: false,
      scheduled_at: scheduledStartAt,
      published_at: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    live_session: {
      id: overrides?.sessionId ?? "sess-1",
      episode_id: overrides?.episodeId ?? 202,
      status: overrides?.status ?? "SCHEDULED",
      scheduled_start_at: scheduledStartAt,
      started_at: null,
      ended_at: null,
      recording_status: "NONE",
      recording_url: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  };
}

describe("Go Live host reminders", () => {
  it("schedules a one-time notification using the server-returned start time and episode title", async () => {
    const env = makeAdapter({ permission: "granted" });
    const details = makeDetails({
      scheduledStartAt: "2027-01-15T18:45:00.000Z",
      episodeTitle: "Lagos Night Mix #4",
    });

    const result = await scheduleHostLiveReminderWithAdapter({
      accountId: 101,
      details,
      adapter: env.adapter,
    });

    assert.equal(result.status, "scheduled");
    assert.equal(env.scheduled.size, 1);
    const [entry] = Array.from(env.scheduled.values());
    assert.equal(entry.title, HOST_REMINDER_TITLE);
    assert.ok(entry.body.includes("Lagos Night Mix #4"));
    assert.equal(entry.date.toISOString(), "2027-01-15T18:45:00.000Z");
    assert.equal(entry.data.sessionId, "sess-1");
    assert.equal(entry.data.accountId, 101);
  });

  it("keeps the session scheduled and reports permission_denied when notifications are denied", async () => {
    const env = makeAdapter({ permission: "denied" });
    const details = makeDetails();

    const result = await scheduleHostLiveReminderWithAdapter({
      accountId: 101,
      details,
      adapter: env.adapter,
    });

    assert.equal(result.status, "permission_denied");
    assert.equal(env.getRequestCalls(), 1);
    assert.equal(env.scheduled.size, 0);
  });

  it("replaces an existing reminder when the session is rescheduled and keeps one per account + session", async () => {
    const env = makeAdapter({ permission: "granted" });

    const first = await scheduleHostLiveReminderWithAdapter({
      accountId: 101,
      details: makeDetails({ scheduledStartAt: "2027-01-15T18:00:00.000Z" }),
      adapter: env.adapter,
    });
    assert.equal(first.status, "scheduled");
    assert.equal(env.scheduled.size, 1);

    const second = await scheduleHostLiveReminderWithAdapter({
      accountId: 101,
      details: makeDetails({ scheduledStartAt: "2027-01-15T19:30:00.000Z" }),
      adapter: env.adapter,
    });
    assert.equal(second.status, "scheduled");
    assert.equal(env.scheduled.size, 1);
    assert.ok(env.cancelledIds.includes(first.notificationId));
    const [entry] = Array.from(env.scheduled.values());
    assert.equal(entry.date.toISOString(), "2027-01-15T19:30:00.000Z");
  });

  it("cancels pending reminders on cancellation or early start without disturbing other accounts", async () => {
    const env = makeAdapter({ permission: "granted" });

    await scheduleHostLiveReminderWithAdapter({
      accountId: 101,
      details: makeDetails({ sessionId: "sess-1", episodeId: 202 }),
      adapter: env.adapter,
    });
    await scheduleHostLiveReminderWithAdapter({
      accountId: 202,
      details: makeDetails({
        ownerUserId: 202,
        sessionId: "sess-2",
        episodeId: 303,
      }),
      adapter: env.adapter,
    });
    assert.equal(env.scheduled.size, 2);

    await cancelHostLiveReminderWithAdapter({
      accountId: 101,
      sessionId: "sess-1",
      episodeId: 202,
      adapter: env.adapter,
    });

    assert.equal(env.scheduled.size, 1);
    const [remaining] = Array.from(env.scheduled.values());
    assert.equal(remaining.data.accountId, 202);
  });

  it("reconciles synced sessions by replacing rescheduled times and removing cancelled/started ones", async () => {
    const env = makeAdapter({ permission: "granted" });

    await scheduleHostLiveReminderWithAdapter({
      accountId: 101,
      details: makeDetails({
        podcastId: 11,
        sessionId: "sess-keep",
        episodeId: 201,
        scheduledStartAt: "2027-01-15T18:00:00.000Z",
      }),
      adapter: env.adapter,
    });
    await scheduleHostLiveReminderWithAdapter({
      accountId: 101,
      details: makeDetails({
        podcastId: 11,
        sessionId: "sess-cancel",
        episodeId: 202,
        scheduledStartAt: "2027-01-15T19:00:00.000Z",
      }),
      adapter: env.adapter,
    });

    await reconcileHostLiveRemindersWithAdapter({
      accountId: 101,
      syncedPodcastIds: [11],
      sessions: [
        {
          sessionId: "sess-keep",
          episodeId: 201,
          podcastId: 11,
          episodeTitle: "Updated Episode",
          podcastTitle: "Midnight Frequencies",
          status: "SCHEDULED",
          scheduledStartAt: "2027-01-15T20:00:00.000Z",
        },
      ],
      adapter: env.adapter,
    });

    assert.equal(env.scheduled.size, 1);
    const [entry] = Array.from(env.scheduled.values());
    assert.equal(entry.data.sessionId, "sess-keep");
    assert.equal(entry.date.toISOString(), "2027-01-15T20:00:00.000Z");
    // Reconciliation must never trigger an unexpected permission prompt.
    assert.equal(env.getRequestCalls(), 2);
  });

  it("verifies signed-in host ownership on tap and opens host setup without auto-starting mic", async () => {
    const env = makeAdapter({ permission: "granted" });
    const details = makeDetails({
      ownerUserId: 101,
      sessionId: "sess-1",
      episodeId: 202,
      status: "SCHEDULED",
    });

    const tapData: HostReminderNotificationData = {
      type: "host_live_reminder",
      accountId: 101,
      sessionId: "sess-1",
      episodeId: 202,
      podcastId: 11,
      episodeTitle: details.episode.title,
      podcastTitle: details.podcast.title,
    };

    const allowed = await resolveHostReminderTapTargetWithAdapter({
      data: tapData,
      signedInUserId: 101,
      fetchOwnedLive: async () => details,
      adapter: env.adapter,
    });
    assert.equal(allowed.kind, "open_host_setup");
    if (allowed.kind === "open_host_setup") {
      assert.equal(allowed.params.mode, "host");
      assert.equal(allowed.params.sessionID, "sess-1");
      assert.equal(allowed.params.sessionStatus, "SCHEDULED");
    }

    const wrongAccount = await resolveHostReminderTapTargetWithAdapter({
      data: tapData,
      signedInUserId: 999,
      fetchOwnedLive: async () => details,
      adapter: env.adapter,
    });
    assert.equal(wrongAccount.kind, "unavailable");
    if (wrongAccount.kind === "unavailable") {
      assert.equal(wrongAccount.reason, "account_mismatch");
    }

    const cancelled = await resolveHostReminderTapTargetWithAdapter({
      data: tapData,
      signedInUserId: 101,
      fetchOwnedLive: async () => makeDetails({ status: "CANCELLED" }),
      adapter: env.adapter,
    });
    assert.equal(cancelled.kind, "unavailable");
    if (cancelled.kind === "unavailable") {
      assert.equal(cancelled.reason, "cancelled_or_ended");
    }
  });
});
