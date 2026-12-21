import { MAX_VIEW_ANGLE, useGame } from "../store/gameStore.ts";
import { SettingRow } from "./Settings.tsx";

// How far the board leans back, per device. Slid right is straight down.
export function ViewAngleSlider() {
  const viewAngle = useGame((s) => s.prefs.viewAngle);
  const setPrefs = useGame((s) => s.setPrefs);
  return (
    <span className="view-angle">
      <input
        type="range"
        aria-label="Board view"
        min={0}
        max={MAX_VIEW_ANGLE}
        step={1}
        value={MAX_VIEW_ANGLE - viewAngle}
        onChange={(e) =>
          setPrefs({ viewAngle: MAX_VIEW_ANGLE - Number(e.target.value) })
        }
      />
      <span className="view-angle-ends" aria-hidden="true">
        <span>Tilted</span>
        <span>Top-down</span>
      </span>
    </span>
  );
}

export function ViewAngleRow() {
  return (
    <SettingRow
      title="Board view"
      desc="Lean the board back for depth, or look straight down on it."
    >
      <ViewAngleSlider />
    </SettingRow>
  );
}

export function ViewAngleField() {
  return (
    <div className="field">
      <span>Board view</span>
      <ViewAngleSlider />
    </div>
  );
}
