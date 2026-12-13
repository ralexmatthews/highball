import { MAX_VIEW_ANGLE, useGame } from "../store/gameStore.ts";

// How far the board leans back, per device. Slid right is straight down.
export function ViewAngleField() {
  const viewAngle = useGame((s) => s.prefs.viewAngle);
  const setPrefs = useGame((s) => s.setPrefs);
  return (
    <label className="field view-angle">
      <span>Board view</span>
      <input
        type="range"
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
    </label>
  );
}
