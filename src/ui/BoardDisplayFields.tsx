import { useGame } from "../store/gameStore.ts";
import { SwitchRow } from "./Settings.tsx";

// Per-device board overlays.
export function BoardDisplayFields() {
  const showOwners = useGame((s) => s.prefs.showOwners);
  const highlightMine = useGame((s) => s.prefs.highlightMine);
  const setPrefs = useGame((s) => s.setPrefs);
  return (
    <>
      <SwitchRow
        title="Color railroads by owner"
        desc="Draw each owned railroad as a solid line in its owner's color."
        on={showOwners}
        set={(v) => setPrefs({ showOwners: v })}
      />
      <SwitchRow
        title="Highlight my railroads"
        desc="Put a glow under every railroad you own so your network stands out."
        on={highlightMine}
        set={(v) => setPrefs({ highlightMine: v })}
      />
    </>
  );
}
