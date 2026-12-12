import { useState } from "react";
import {
  DECLARE_OPTIONS,
  MAX_PLAYERS,
  PLAYER_COLORS,
  type PlayerColor,
} from "../engine/index.ts";
import { PLAYER_HEX, PLAYER_LABEL } from "../render/colors.ts";
import { loadSave, useGame } from "../store/gameStore.ts";
import { money } from "./format.ts";
import { MapStyleField } from "./MapStyleField.tsx";
import { TokenIcon } from "./TokenIcon.tsx";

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
      </div>
    </div>
  );
}
