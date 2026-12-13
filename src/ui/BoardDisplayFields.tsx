import { useGame } from "../store/gameStore.ts";

function Toggle({
  label,
  on,
  set,
}: {
  label: string;
  on: boolean;
  set: (on: boolean) => void;
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="seg">
        <button
          type="button"
          className={on ? "on" : ""}
          onClick={() => set(true)}
        >
          On
        </button>
        <button
          type="button"
          className={on ? "" : "on"}
          onClick={() => set(false)}
        >
          Off
        </button>
      </div>
    </div>
  );
}

// Per-device board overlays.
export function BoardDisplayFields() {
  const showOwners = useGame((s) => s.prefs.showOwners);
  const highlightMine = useGame((s) => s.prefs.highlightMine);
  const setPrefs = useGame((s) => s.setPrefs);
  return (
    <>
      <Toggle
        label="Color railroads by owner"
        on={showOwners}
        set={(v) => setPrefs({ showOwners: v })}
      />
      <Toggle
        label="Highlight my railroads"
        on={highlightMine}
        set={(v) => setPrefs({ highlightMine: v })}
      />
    </>
  );
}
