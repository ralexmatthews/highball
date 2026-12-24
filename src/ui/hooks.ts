import { useEffect, useState, useSyncExternalStore } from "react";
import { useNet } from "../store/netStore.ts";

// Current time, re-rendering every `ms` while `active`.
export function useNow(active: boolean, ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [active, ms]);
  return now;
}

function watchOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(watchOnline, () => navigator.onLine);
}

// Keeps the screen awake while `active`. Best-effort: unsupported or denied requests are ignored.
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const acquire = () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released))
        return;
      navigator.wakeLock.request("screen").then(
        (l) => {
          if (done) void l.release();
          else lock = l;
        },
        () => {},
      );
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

// Online only: waiting for the server to accept the last action, or a bot is standing in.
export function useBusy(): boolean {
  return useNet(
    (s) =>
      s.pendingActionId !== null ||
      (s.room?.you
        ? (s.room.seats[s.room.you.seatIndex]?.standIn ?? false)
        : false),
  );
}
