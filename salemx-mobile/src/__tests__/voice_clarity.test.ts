import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  resolveVoiceClarityBadge,
  VoiceClarityController,
  type VoiceClarityLocalTrack,
  type VoiceClarityProcessor,
  type VoiceClarityState,
} from "../live/voiceClarityCore.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, "..");

function createFakeProcessor(opts?: {
  failSetEnabled?: boolean;
  onEnable?: (enabled: boolean) => void;
}) {
  const calls: string[] = [];
  let active = false;

  const processor: VoiceClarityProcessor = {
    name: "livekit-noise-filter",
    init: async () => {
      calls.push("init");
    },
    onPublish: async () => {
      calls.push("onPublish");
    },
    setEnabled: async (enable: boolean) => {
      calls.push(`setEnabled:${enable}`);
      if (enable && opts?.failSetEnabled) {
        return false;
      }
      active = enable;
      opts?.onEnable?.(enable);
      return enable;
    },
    destroy: async () => {
      calls.push("destroy");
      active = false;
    },
  };

  return { processor, calls, isActive: () => active };
}

function createFakeTrack(): VoiceClarityLocalTrack & {
  attachedCount: number;
  stopped: boolean;
} {
  let attached: VoiceClarityProcessor | undefined;
  return {
    attachedCount: 0,
    stopped: false,
    getProcessor() {
      return attached;
    },
    async setProcessor(proc: VoiceClarityProcessor) {
      attached = proc;
      this.attachedCount += 1;
      await proc.init({} as any);
    },
  };
}

describe("Go Live Voice Clarity controller", () => {
  it("reports unsupported cleanly when Krisp native module is unavailable", async () => {
    const controller = new VoiceClarityController({
      isSupported: () => false,
      createProcessor: () => {
        throw new Error("should not be created");
      },
      isNativeActive: () => false,
    });

    assert.equal(controller.getState().supported, false);
    assert.equal(controller.getState().status, "unsupported");
    assert.equal(controller.getState().active, false);

    const afterToggle = await controller.setEnabled(true, null);
    assert.equal(afterToggle.status, "unsupported");
    assert.equal(afterToggle.active, false);
  });

  it("shows Active only after native Krisp activation succeeds and preserves the single track when toggled off", async () => {
    let nativeReady = false;
    const fake = createFakeProcessor({
      onEnable: (enable) => {
        nativeReady = enable;
      },
    });
    const controller = new VoiceClarityController({
      isSupported: () => true,
      createProcessor: () => fake.processor,
      isNativeActive: () => nativeReady,
    });

    const observed: VoiceClarityState[] = [];
    controller.setListener((state) => observed.push(state));

    // Pre-connect setup toggle marks requested without claiming active prematurely.
    const preConnect = await controller.setEnabled(true, null);
    assert.equal(preConnect.requested, true);
    assert.equal(preConnect.active, false);
    assert.equal(preConnect.status, "off");
    assert.equal(resolveVoiceClarityBadge(preConnect, false).label, "Ready");

    // Once the single microphone track publishes, the filter starts cleanly.
    const room = {} as any;
    const track = createFakeTrack();
    const active = await controller.applyToTrack(room, track, () => true);
    assert.equal(active.status, "active");
    assert.equal(active.active, true);
    assert.equal(track.attachedCount, 1);
    assert.equal(resolveVoiceClarityBadge(active, true).label, "Active");
    assert.ok(observed.some((s) => s.status === "starting" && !s.active));

    // Deduplicated call for the same track does not attach a second processor.
    await controller.applyToTrack(room, track, () => true);
    assert.equal(track.attachedCount, 1);

    // Turning Voice Clarity off keeps the processor attached with setEnabled(false)
    // and never stops the active mic track.
    const off = await controller.setEnabled(false, room, track, () => true);
    assert.equal(off.status, "off");
    assert.equal(off.active, false);
    assert.equal(track.stopped, false);
    assert.ok(fake.calls.includes("setEnabled:false"));
  });

  it("falls back to standard microphone processing if filter activation fails", async () => {
    const fake = createFakeProcessor({ failSetEnabled: true });
    const controller = new VoiceClarityController({
      isSupported: () => true,
      createProcessor: () => fake.processor,
      isNativeActive: () => false,
    });

    await controller.setEnabled(true, null);
    const room = {} as any;
    const track = createFakeTrack();
    const result = await controller.applyToTrack(room, track, () => true);

    assert.equal(result.requested, true);
    assert.equal(result.active, false);
    assert.equal(result.status, "fallback");
    assert.equal(track.stopped, false);
    assert.equal(resolveVoiceClarityBadge(result, true).label, "Standard fallback");
  });

  it("wires Voice Clarity into host setup on StartLiveScreen and LiveRoomScreen", () => {
    const startLiveSource = fs.readFileSync(
      path.join(srcRoot, "screens/StartLiveScreen.tsx"),
      "utf8",
    );
    const liveRoomSource = fs.readFileSync(
      path.join(srcRoot, "screens/LiveRoomScreen.tsx"),
      "utf8",
    );
    const liveAudioRoomSource = fs.readFileSync(
      path.join(srcRoot, "live/liveAudioRoom.ts"),
      "utf8",
    );

    assert.match(startLiveSource, /VoiceClarityControl/);
    assert.match(startLiveSource, /setVoiceClarityEnabled/);
    assert.match(liveRoomSource, /VoiceClarityControl/);
    assert.match(liveRoomSource, /setVoiceClarityEnabled/);
    assert.match(liveAudioRoomSource, /VoiceClarityController/);
  });
});
