import { useState } from "react";
import {
  DECLARE_OPTIONS,
  MAX_PLAYERS,
  PLAYER_COLORS,
  type PlayerColor,
} from "../engine/index.ts";
import { PLAYER_HEX, PLAYER_LABEL } from "../render/colors.ts";
import { isRoomCode, normalizeRoomCode } from "../net/codes.ts";
import { keepStorage } from "../pwa/register.ts";
import { loadSave, useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { money } from "./format.ts";
import { useOnline } from "./hooks.ts";
import { MapStyleRow } from "./MapStyleField.tsx";
import { ScreenTip } from "./ScreenTip.tsx";
import { BotSpeedRow, SettingRow, SettingsGroup } from "./Settings.tsx";
import { ViewAngleRow } from "./ViewAngleField.tsx";
import { TokenIcon } from "./TokenIcon.tsx";

// The online game this device was last in, so a dropped phone or closed tab is one tap back.
function Rejoin() {
  const openRoom = useNet((s) => s.openRoom);
  const lastRoom = useNet((s) => s.lastRoom);
  const forgetLastRoom = useNet((s) => s.forgetLastRoom);
  const online = useOnline();
  if (!lastRoom) return null;
  return (
    <div className="rejoin">
      <button
        type="button"
        className="btn gold"
        disabled={!online}
        onClick={() => openRoom({ kind: lastRoom.kind, code: lastRoom.code })}
      >
        Rejoin game <span className="code">{lastRoom.code}</span>
      </button>
      <button
        type="button"
        className="btn small ghost"
        aria-label="Forget this game"
        onClick={forgetLastRoom}
      >
        ✕
      </button>
      {/* Always rendered, so screen readers hear the text appear. */}
      <p className="hint" role="status">
        {!online && "You're offline. Rejoining a game needs a connection."}
      </p>
    </div>
  );
}

function WinWithRow({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <SettingRow
      title="Win with"
      desc="The cash you need before you can declare and race home."
    >
      <div className="seg">
        {DECLARE_OPTIONS.map((amt) => (
          <button
            key={amt}
            type="button"
            className={amt === value ? "on" : ""}
            onClick={() => onChange(amt)}
          >
            {money(amt)}
          </button>
        ))}
      </div>
    </SettingRow>
  );
}

function HostPanel({
  declareAmount,
  setDeclareAmount,
}: {
  declareAmount: number;
  setDeclareAmount: (n: number) => void;
}) {
  const speed = useGame((s) => s.prefs.speed);
  const mapStyle = useGame((s) => s.prefs.mapStyle);
  const tv = useGame((s) => s.prefs.hostTv);
  const setPrefs = useGame((s) => s.setPrefs);
  const hostRoom = useNet((s) => s.hostRoom);
  const [hosting, setHosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const online = useOnline();

  const host = async () => {
    setHosting(true);
    setError(null);
    await hostRoom({
      tv,
      declareAmount: DECLARE_OPTIONS.find((a) => a === declareAmount),
      speed,
      mapStyle,
    });
    // On success the app has already moved to the lobby.
    const st = useNet.getState();
    if (st.route.kind === "local") {
      setHosting(false);
      setError(st.lastError?.message ?? "Couldn't create a game.");
      st.clearError();
    }
  };

  return (
    <div className="home-panel">
      <SettingsGroup title="Host a game">
        <SettingRow
          title="Screens"
          desc="Put the board on a TV for everyone, or play with only phones."
        >
          <div className="seg">
            {[true, false].map((on) => (
              <button
                key={String(on)}
                type="button"
                className={on === tv ? "on" : ""}
                onClick={() => setPrefs({ hostTv: on })}
              >
                {on ? "TV + phones" : "Just phones"}
              </button>
            ))}
          </div>
        </SettingRow>
        <WinWithRow value={declareAmount} onChange={setDeclareAmount} />
        <BotSpeedRow />
        <MapStyleRow />
      </SettingsGroup>
      <p className="hint" role="status">
        {!online
          ? "You're offline. Hosting a game needs a connection."
          : tv
            ? "Open this on the TV. Everyone else scans its code to join from their phone."
            : "Do this on your own phone. You play on it too, and it has the code for everyone else to join."}
      </p>
      <div className="menu-actions">
        <button
          type="button"
          className="btn primary"
          disabled={hosting || !online}
          onClick={() => void host()}
        >
          {hosting ? "Hosting…" : "Host game"}
        </button>
      </div>
      {error && <p className="home-error">{error}</p>}
    </div>
  );
}

function JoinPanel() {
  const openRoom = useNet((s) => s.openRoom);
  const [code, setCode] = useState("");
  const online = useOnline();
  const ok = online && isRoomCode(code);
  return (
    <form
      className="home-panel home-join"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) openRoom({ kind: "seat", code });
      }}
    >
      <label className="field">
        <span>Game code</span>
        <input
          className="code-input big"
          autoFocus
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="ABCD"
          value={code}
          onChange={(e) =>
            setCode(normalizeRoomCode(e.target.value).slice(0, 4))
          }
        />
      </label>
      <p className="hint" role="status">
        {online
          ? "The 4-letter code on the TV or on another player's phone."
          : "You're offline. Joining a game needs a connection."}
      </p>
      <button type="submit" className="btn primary" disabled={!ok}>
        Join
      </button>
    </form>
  );
}

type HomeTab = "solo" | "host" | "join";

const TABS: { id: HomeTab; label: string }[] = [
  { id: "solo", label: "Single player" },
  { id: "host", label: "Host" },
  { id: "join", label: "Join" },
];

export function Menu() {
  const prefs = useGame((s) => s.prefs);
  const newGame = useGame((s) => s.newGame);
  const continueGame = useGame((s) => s.continueGame);
  const [name, setName] = useState(prefs.name);
  const [color, setColor] = useState<PlayerColor>(prefs.color);
  const [opponents, setOpponents] = useState(prefs.opponents);
  const [declareAmount, setDeclareAmount] = useState(prefs.declareAmount);
  const [hasSave] = useState(() => loadSave() !== null);
  const [tab, setTab] = useState<HomeTab>("solo");

  return (
    <div className="menu">
      <div className="menu-card launch">
        <header className="launch-head">
          <h1 className="menu-title">HIGHBALL</h1>
          <p className="menu-sub">
            Haul freight. Buy railroads. Race home rich.
          </p>
        </header>
        <ScreenTip />
        <Rejoin />

        <div className="home-tabs" role="tablist" aria-label="Game mode">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`home-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="home-panel"
              className={tab === t.id ? "on" : ""}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div
          id="home-panel"
          role="tabpanel"
          aria-labelledby={`home-tab-${tab}`}
        >
          {tab === "host" ? (
            <HostPanel
              declareAmount={declareAmount}
              setDeclareAmount={setDeclareAmount}
            />
          ) : tab === "join" ? (
            <JoinPanel />
          ) : (
            <div className="launch-groups">
              <div className="launch-col">
                <div className="launch-player">
                  <SettingsGroup title="Your player">
                    <SettingRow title="Name" className="name-row">
                      <input
                        className="text-input"
                        aria-label="Your name"
                        value={name}
                        maxLength={14}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </SettingRow>
                    <SettingRow
                      title="Color"
                      desc="Your train, and your railroads when they're colored by owner."
                    >
                      <div
                        className="swatches"
                        role="radiogroup"
                        aria-label="Your color"
                      >
                        {PLAYER_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            role="radio"
                            aria-checked={c === color}
                            aria-label={PLAYER_LABEL[c]}
                            className={`swatch ${c === color ? "on" : ""}`}
                            onClick={() => setColor(c)}
                          >
                            <TokenIcon color={PLAYER_HEX[c]} />
                          </button>
                        ))}
                      </div>
                    </SettingRow>
                  </SettingsGroup>
                </div>

                <div className="launch-display">
                  <SettingsGroup title="Display">
                    <MapStyleRow />
                    <ViewAngleRow />
                  </SettingsGroup>
                </div>
              </div>
              <div className="launch-col">
                <div className="launch-game">
                  <SettingsGroup title="New game">
                    <SettingRow
                      title="Opponents"
                      desc="How many bots you'll race against."
                    >
                      <div className="seg">
                        {Array.from(
                          { length: MAX_PLAYERS - 1 },
                          (_, i) => i + 1,
                        ).map((n) => (
                          <button
                            key={n}
                            type="button"
                            className={n === opponents ? "on" : ""}
                            onClick={() => setOpponents(n)}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </SettingRow>
                    <WinWithRow
                      value={declareAmount}
                      onChange={setDeclareAmount}
                    />
                    <BotSpeedRow />
                  </SettingsGroup>
                </div>

                <div className="menu-actions">
                  {hasSave && (
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => {
                        void keepStorage(navigator.storage);
                        continueGame();
                      }}
                    >
                      Continue game
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => {
                      void keepStorage(navigator.storage);
                      newGame({
                        name: name.trim() || "You",
                        color,
                        opponents,
                        declareAmount,
                      });
                    }}
                  >
                    Start game
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
