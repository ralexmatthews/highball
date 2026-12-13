import type { MapStyle } from "../net/protocol.ts";
import { useGame } from "./gameStore.ts";
import { useNet } from "./netStore.ts";

// Online: this device's override, else the host's pick for the room. Offline: this device's.
export function useMapStyle(): MapStyle {
  const local = useGame((s) => s.prefs.mapStyle);
  const online = useNet((s) =>
    s.route.kind === "local"
      ? null
      : (s.mapStyleOverride ?? s.room?.config.mapStyle ?? null),
  );
  return online ?? local;
}
