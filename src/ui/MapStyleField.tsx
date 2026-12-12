import { useGame, type MapStyle } from "../store/gameStore.ts";

const STYLES: { id: MapStyle; label: string }[] = [
  { id: "classic", label: "Classic" },
  { id: "realistic", label: "Realistic" },
];

export function MapStyleField() {
  const mapStyle = useGame((s) => s.prefs.mapStyle);
  const setPrefs = useGame((s) => s.setPrefs);
  return (
    <div className="field">
      <span>Map</span>
      <div className="seg">
        {STYLES.map((st) => (
          <button
            key={st.id}
            type="button"
            className={mapStyle === st.id ? "on" : ""}
            onClick={() => setPrefs({ mapStyle: st.id })}
          >
            {st.label}
          </button>
        ))}
      </div>
    </div>
  );
}
