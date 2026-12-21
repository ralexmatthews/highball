import { useGame, type MapStyle } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { SettingRow } from "./Settings.tsx";

const STYLES: { id: MapStyle; label: string }[] = [
  { id: "classic", label: "Classic" },
  { id: "realistic", label: "Realistic" },
];

function Field({ children }: { children: React.ReactNode }) {
  return (
    <div className="field">
      <span>Map</span>
      {children}
    </div>
  );
}

export function MapStyleControl() {
  const mapStyle = useGame((s) => s.prefs.mapStyle);
  const setPrefs = useGame((s) => s.setPrefs);
  return (
    <MapStyleSeg
      value={mapStyle}
      onChange={(id) => setPrefs({ mapStyle: id })}
    />
  );
}

export function MapStyleRow() {
  return (
    <SettingRow
      title="Map"
      desc="Classic is the flat board-game map. Realistic uses satellite imagery."
    >
      <MapStyleControl />
    </SettingRow>
  );
}

// The host's control for the room's map style.
export function RoomMapStyleControl({ value }: { value: MapStyle }) {
  const configure = useNet((s) => s.configure);
  return (
    <MapStyleSeg value={value} onChange={(id) => configure({ mapStyle: id })} />
  );
}

export function RoomMapStyleField({ value }: { value: MapStyle }) {
  return (
    <Field>
      <RoomMapStyleControl value={value} />
    </Field>
  );
}

// A player's own choice in online play, defaulting to the TV's.
export function DeviceMapStyleControl() {
  const override = useNet((s) => s.mapStyleOverride);
  const setOverride = useNet((s) => s.setMapStyleOverride);
  return (
    <div className="seg">
      <button
        type="button"
        className={override === null ? "on" : ""}
        onClick={() => setOverride(null)}
      >
        Match TV
      </button>
      {STYLES.map((st) => (
        <button
          key={st.id}
          type="button"
          className={override === st.id ? "on" : ""}
          onClick={() => setOverride(st.id)}
        >
          {st.label}
        </button>
      ))}
    </div>
  );
}

function MapStyleSeg({
  value,
  onChange,
}: {
  value: MapStyle;
  onChange: (id: MapStyle) => void;
}) {
  return (
    <div className="seg">
      {STYLES.map((st) => (
        <button
          key={st.id}
          type="button"
          className={value === st.id ? "on" : ""}
          onClick={() => onChange(st.id)}
        >
          {st.label}
        </button>
      ))}
    </div>
  );
}
