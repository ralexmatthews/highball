import { useGame } from "../store/gameStore.ts";

export function SettingsGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="set-group">
      <h3>{title}</h3>
      <div className="set-card">{children}</div>
    </section>
  );
}

function SettingText({ title, desc }: { title: string; desc?: string }) {
  return (
    <span className="set-text">
      <span className="set-title">{title}</span>
      {desc && <span className="set-desc">{desc}</span>}
    </span>
  );
}

export function SettingRow({
  title,
  desc,
  className,
  children,
}: {
  title: string;
  desc?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className ? `set-row ${className}` : "set-row"}>
      <SettingText title={title} desc={desc} />
      <div className="set-control">{children}</div>
    </div>
  );
}

// The whole row is the hit target, not just the switch.
export function SwitchRow({
  title,
  desc,
  on,
  set,
  disabled = false,
}: {
  title: string;
  desc: string;
  on: boolean;
  set: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="set-row switch-row">
      <SettingText title={title} desc={desc} />
      <button
        type="button"
        role="switch"
        aria-checked={on}
        className="switch"
        disabled={disabled}
        onClick={() => set(!on)}
      >
        <span className="switch-knob" />
      </button>
    </label>
  );
}

export function BotSpeedRow() {
  const speed = useGame((s) => s.prefs.speed);
  const setPrefs = useGame((s) => s.setPrefs);
  return (
    <SettingRow
      title="Bot speed"
      desc="How long the bots pause between their rolls and moves."
    >
      <div className="seg">
        {(["normal", "fast"] as const).map((sp) => (
          <button
            key={sp}
            type="button"
            className={speed === sp ? "on" : ""}
            onClick={() => setPrefs({ speed: sp })}
          >
            {sp === "normal" ? "Normal" : "Fast"}
          </button>
        ))}
      </div>
    </SettingRow>
  );
}
