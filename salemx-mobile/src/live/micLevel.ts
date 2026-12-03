import { useEffect, useState } from "react";

import {
  getHostLiveMicState,
  selectHostLiveMicStateForSession,
  subscribeHostLiveMicState,
  type HostLiveMicState,
} from "./micLevelCore";

export * from "./micLevelCore";

/**
 * React hook returning the live microphone state for a given host session ID.
 * If another session is connected, this session reports as disconnected.
 */
export function useHostLiveMicState(sessionId?: string | null): HostLiveMicState {
  const [snapshot, setSnapshot] = useState<HostLiveMicState>(() =>
    getHostLiveMicState(),
  );

  useEffect(() => {
    setSnapshot(getHostLiveMicState());
    return subscribeHostLiveMicState(setSnapshot);
  }, []);

  return selectHostLiveMicStateForSession(snapshot, sessionId);
}
