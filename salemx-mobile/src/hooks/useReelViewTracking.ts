import { useCallback, useEffect, useRef } from "react";

import { recordReelViewProgress } from "../api/reels";

const REPORT_INTERVAL_MS = 1_000;

function createSessionID() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
    /[xy]/g,
    (character) => {
      const random = Math.floor(Math.random() * 16);
      const value = character === "x" ? random : (random & 0x3) | 0x8;

      return value.toString(16);
    },
  );
}

/*
 * Reel view tracking deliberately uses wall-clock foreground playback time,
 * not the playhead position, as its watched-time authority.
 *
 * Seeking therefore cannot manufacture watched_ms.
 *
 * The backend applies its own elapsed-time clamp as a second layer of
 * protection, so client and server cooperate rather than trusting either
 * source alone.
 */
type Options = {
  reelID: number;
  active: boolean;
  screenFocused: boolean;
  paused: boolean;
  getPositionMS: () => number;
  getDurationMS: () => number;
};

export function useReelViewTracking({
  reelID,
  active,
  screenFocused,
  paused,
  getPositionMS,
  getDurationMS,
}: Options) {
  const sessionIDRef = useRef<string | null>(null);

  const watchedMSRef = useRef(0);

  const playingSinceRef = useRef<number | null>(null);

  const startRequestRef = useRef<Promise<unknown> | null>(null);

  const generationRef = useRef(0);

  const accumulateForegroundTime = useCallback(() => {
    const startedAt = playingSinceRef.current;

    if (startedAt === null) {
      return;
    }

    const now = Date.now();

    watchedMSRef.current += Math.max(0, now - startedAt);

    playingSinceRef.current = now;
  }, []);

  const sendProgress = useCallback(
    async (generation: number) => {
      const sessionID = sessionIDRef.current;

      if (!sessionID) {
        return;
      }

      accumulateForegroundTime();

      /*
       * Always wait for the zero-progress start request first.
       * The backend intentionally rejects a brand-new session
       * whose first request already contains watched time.
       */
      try {
        await startRequestRef.current;
      } catch {
        return;
      }

      if (
        generation !== generationRef.current ||
        sessionID !== sessionIDRef.current
      ) {
        return;
      }

      const durationMS = Math.max(0, Math.round(getDurationMS()));

      const positionMS = Math.max(0, Math.round(getPositionMS()));

      const watchedMS = Math.max(0, Math.round(watchedMSRef.current));

      try {
        await recordReelViewProgress(reelID, {
          session_id: sessionID,
          duration_ms: durationMS,
          watched_ms: watchedMS,
          position_ms: positionMS,
        });
      } catch (error) {
        console.warn("[Reels] progress tracking failed", error);
      }
    },
    [accumulateForegroundTime, getDurationMS, getPositionMS, reelID],
  );

  useEffect(() => {
    if (!active || !screenFocused) {
      return;
    }

    const generation = generationRef.current + 1;

    generationRef.current = generation;

    const sessionID = createSessionID();

    sessionIDRef.current = sessionID;
    watchedMSRef.current = 0;

    if (!paused) {
      playingSinceRef.current = Date.now();
    } else {
      playingSinceRef.current = null;
    }

    const durationMS = Math.max(0, Math.round(getDurationMS()));

    const positionMS = Math.max(0, Math.round(getPositionMS()));

    const startRequest = recordReelViewProgress(reelID, {
      session_id: sessionID,
      duration_ms: durationMS,
      watched_ms: 0,
      position_ms: positionMS,
    });

    /*
     * Attach a rejection handler immediately so a temporary
     * analytics/network failure never becomes an unhandled promise.
     */
    startRequest.catch((error) => {
      console.warn("[Reels] view session start failed", error);
    });

    startRequestRef.current = startRequest;

    return () => {
      accumulateForegroundTime();

      /*
       * Capture the final values before invalidating this generation.
       */
      const finalSessionID = sessionIDRef.current;

      const finalWatchedMS = Math.max(0, Math.round(watchedMSRef.current));

      const finalDurationMS = Math.max(0, Math.round(getDurationMS()));

      const finalPositionMS = Math.max(0, Math.round(getPositionMS()));

      const startPromise = startRequestRef.current;

      generationRef.current += 1;
      playingSinceRef.current = null;

      if (finalSessionID && startPromise) {
        void startPromise
          .then(() =>
            recordReelViewProgress(reelID, {
              session_id: finalSessionID,
              duration_ms: finalDurationMS,
              watched_ms: finalWatchedMS,
              position_ms: finalPositionMS,
            }),
          )
          .catch(() => undefined);
      }

      if (sessionIDRef.current === finalSessionID) {
        sessionIDRef.current = null;
        startRequestRef.current = null;
      }
    };
  }, [
    active,
    accumulateForegroundTime,
    getDurationMS,
    getPositionMS,
    reelID,
    screenFocused,
  ]);

  /*
   * Pause/resume changes do not create a new Reel view session.
   * They only stop or restart genuine watch-time accumulation.
   */
  useEffect(() => {
    if (!active || !screenFocused) {
      playingSinceRef.current = null;
      return;
    }

    if (paused) {
      accumulateForegroundTime();
      playingSinceRef.current = null;
      return;
    }

    if (playingSinceRef.current === null) {
      playingSinceRef.current = Date.now();
    }
  }, [active, accumulateForegroundTime, paused, screenFocused]);

  /*
   * Periodic progress provides useful recommendation signals even
   * when the user remains on the same Reel for a long time.
   */
  useEffect(() => {
    if (!active || !screenFocused) {
      return;
    }

    const generation = generationRef.current;

    const interval = setInterval(() => {
      void sendProgress(generation);
    }, REPORT_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [active, screenFocused, sendProgress]);
}
