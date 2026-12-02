import test from "node:test";
import assert from "node:assert/strict";

import {
  formatBroadcastSchedule,
  formatLiveBroadcastAccessibilityLabel,
  formatUpcomingBroadcastAccessibilityLabel,
  resolveLiveHeaderSummary,
  toggleHostPanel,
} from "../utils/goLiveScreen.ts";

test("resolveLiveHeaderSummary highlights active broadcasts with explicit Live text", () => {
  const oneLive = resolveLiveHeaderSummary({ liveCount: 1, upcomingCount: 4 });
  assert.equal(oneLive.isLive, true);
  assert.equal(oneLive.label, "Live · 1");
  assert.equal(oneLive.canJumpToUpcoming, false);

  const manyLive = resolveLiveHeaderSummary({ liveCount: 3, upcomingCount: 0 });
  assert.equal(manyLive.isLive, true);
  assert.equal(manyLive.label, "Live · 3");
});

test("resolveLiveHeaderSummary makes upcoming broadcasts easy to find when off air", () => {
  const withUpcoming = resolveLiveHeaderSummary({
    liveCount: 0,
    upcomingCount: 5,
  });
  assert.equal(withUpcoming.isLive, false);
  assert.equal(withUpcoming.label, "5 upcoming");
  assert.equal(withUpcoming.canJumpToUpcoming, true);

  const emptyAll = resolveLiveHeaderSummary({
    liveCount: 0,
    upcomingCount: 0,
  });
  assert.equal(emptyAll.isLive, false);
  assert.equal(emptyAll.label, "Off air");
  assert.equal(emptyAll.canJumpToUpcoming, false);
});

test("toggleHostPanel opens grouped creation/scheduling/management forms and collapses on repeat tap", () => {
  assert.equal(toggleHostPanel(null, "live"), "live");
  assert.equal(toggleHostPanel("live", "live"), null);
  assert.equal(toggleHostPanel("live", "upload"), "upload");
  assert.equal(toggleHostPanel("upload", "manage"), "manage");
});

test("formatBroadcastSchedule formats ISO dates concisely and falls back safely on invalid input", () => {
  const formatted = formatBroadcastSchedule("2026-12-02T15:30:00.000Z");
  assert.ok(formatted.length > 0);
  assert.notEqual(formatted, "2026-12-02T15:30:00.000Z");

  assert.equal(formatBroadcastSchedule("invalid-date"), "invalid-date");
});

test("accessibility labels clearly announce Live and Upcoming status without relying on color", () => {
  const liveLabel = formatLiveBroadcastAccessibilityLabel({
    episodeTitle: "Late Night Sounds",
    podcastTitle: "Salem Sessions",
  });
  assert.ok(liveLabel.includes("Live:"));
  assert.ok(liveLabel.includes("Late Night Sounds"));
  assert.ok(liveLabel.includes("Salem Sessions"));
  assert.ok(liveLabel.includes("Join live"));

  const upcomingLabel = formatUpcomingBroadcastAccessibilityLabel({
    episodeTitle: "Friday Showcase",
    podcastTitle: "Creator Spotlight",
    scheduledStartAt: "2026-12-05T18:00:00.000Z",
  });
  assert.ok(upcomingLabel.includes("Upcoming:"));
  assert.ok(upcomingLabel.includes("Friday Showcase"));
  assert.ok(upcomingLabel.includes("Creator Spotlight"));
});
