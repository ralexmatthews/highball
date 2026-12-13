import { useState } from "react";
import {
  DECLARE_OPTIONS,
  MAX_PLAYERS,
  PLAYER_COLORS,
  type PlayerColor,
} from "../engine/index.ts";
import { PLAYER_HEX, PLAYER_LABEL } from "../render/colors.ts";
import { isRoomCode, normalizeRoomCode } from "../net/codes.ts";
import { loadSave, useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { money } from "./format.ts";
import { MapStyleField } from "./MapStyleField.tsx";
import { ViewAngleField } from "./ViewAngleField.tsx";
import { TokenIcon } from "./TokenIcon.tsx";

// The online game this device was last in, so a dropped phone or closed tab is one tap back.
function Rejoin() {
  const openRoom = useNet((s) => s.openRoom);
  const lastRoom = useNet((s) => s.lastRoom);
  const forgetLastRoom = useNet((s) => s.forgetLastRoom);
  if (!lastRoom) return null;
  return (
    <div className="rejoin">
      <button
        type="button"
        className="btn gold"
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
    </div>
  );
}

function OnlineActions({ declareAmount }: { declareAmount: number }) {
  const speed = useGame((s) => s.prefs.speed);
  const mapStyle = useGame((s) => s.prefs.mapStyle);
  const hostRoom = useNet((s) => s.hostRoom);
  const openRoom = useNet((s) => s.openRoom);
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState("");
  const [hosting, setHosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const host = async () => {
    setHosting(true);
    setError(null);
    await hostRoom({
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
    <div className="menu-online">
      <span className="menu-online-label">Play together</span>
      <button
        type="button"
        className="btn"
        disabled={hosting}
        onClick={() => void host()}
      >
        {hosting ? "Hosting…" : "Host a game"}
      </button>
      {joining ? (
        <form
          className="menu-join"
          onSubmit={(e) => {
            e.preventDefault();
            if (isRoomCode(code)) openRoom({ kind: "seat", code });
          }}
        >
          <input
            className="code-input"
            aria-label="Game code"
            autoFocus
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="CODE"
            maxLength={4}
            value={code}
            onChange={(e) =>
              setCode(normalizeRoomCode(e.target.value).slice(0, 4))
            }
          />
          <button
            type="submit"
            className="btn primary"
            disabled={!isRoomCode(code)}
          >
            Join
          </button>
        </form>
      ) : (
        <button type="button" className="btn" onClick={() => setJoining(true)}>
          Join a game
        </button>
      )}
      {error && <span className="menu-online-error">{error}</span>}
    </div>
  );
}

export function Menu() {
  const prefs = useGame((s) => s.prefs);
  const newGame = useGame((s) => s.newGame);
  const continueGame = useGame((s) => s.continueGame);
  const setPrefs = useGame((s) => s.setPrefs);
  const [name, setName] = useState(prefs.name);
  const [color, setColor] = useState<PlayerColor>(prefs.color);
  const [opponents, setOpponents] = useState(prefs.opponents);
  const [declareAmount, setDeclareAmount] = useState(prefs.declareAmount);
  const [hasSave] = useState(() => loadSave() !== null);

  return (
    <div className="menu">
      <div className="menu-card">
        <h1 className="menu-title">HIGHBALL</h1>
        <p className="menu-sub">Haul freight. Buy railroads. Race home rich.</p>
        <Rejoin />

        <div className="menu-grid">
          <label className="field">
            <span>Your name</span>
            <input
              value={name}
              maxLength={14}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <div className="field">
            <span>Your color</span>
            <div className="swatches" role="radiogroup" aria-label="Your color">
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
          </div>

          <div className="field">
            <span>Opponents</span>
            <div className="seg">
              {Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => i + 1).map(
                (n) => (
                  <button
                    key={n}
                    type="button"
                    className={n === opponents ? "on" : ""}
                    onClick={() => setOpponents(n)}
                  >
                    {n}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="field">
            <span>Win with</span>
            <div className="seg">
              {DECLARE_OPTIONS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className={amt === declareAmount ? "on" : ""}
                  onClick={() => setDeclareAmount(amt)}
                >
                  {money(amt)}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span>Bot speed</span>
            <div className="seg">
              {(["normal", "fast"] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  className={prefs.speed === sp ? "on" : ""}
                  onClick={() => setPrefs({ speed: sp })}
                >
                  {sp === "normal" ? "Normal" : "Fast"}
                </button>
              ))}
            </div>
          </div>

          <MapStyleField />
          <ViewAngleField />
        </div>

        <div className="menu-actions">
          {hasSave && (
            <button type="button" className="btn ghost" onClick={continueGame}>
              Continue game
            </button>
          )}
          <button
            type="button"
            className="btn primary"
            onClick={() =>
              newGame({
                name: name.trim() || "You",
                color,
                opponents,
                declareAmount,
              })
            }
          >
            Start game
          </button>
        </div>

        <OnlineActions declareAmount={declareAmount} />
      </div>
    </div>
  );
}
