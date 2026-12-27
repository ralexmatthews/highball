import { useState } from "react";
import { PLAYER_COLORS, type PlayerColor } from "../engine/index.ts";
import {
  isRoomCode,
  normalizeDigits,
  normalizeRoomCode,
} from "../net/codes.ts";
import {
  MAX_NAME_LENGTH,
  SEAT_CODE_DIGITS,
  type SeatView,
} from "../net/protocol.ts";
import { PLAYER_HEX, PLAYER_LABEL } from "../render/colors.ts";
import { useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { ScreenTip } from "./ScreenTip.tsx";
import { takenColors } from "./seats.ts";
import { TokenIcon } from "./TokenIcon.tsx";

export function ColorPicker({
  value,
  taken,
  onChange,
}: {
  value: PlayerColor;
  taken: ReadonlySet<PlayerColor>;
  onChange: (c: PlayerColor) => void;
}) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Your color">
      {PLAYER_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={c === value}
          aria-label={
            taken.has(c) ? `${PLAYER_LABEL[c]} (taken)` : PLAYER_LABEL[c]
          }
          disabled={taken.has(c)}
          className={`swatch ${c === value ? "on" : ""}`}
          onClick={() => onChange(c)}
        >
          <TokenIcon color={PLAYER_HEX[c]} />
        </button>
      ))}
    </div>
  );
}

function CodeField({ code }: { code: string }) {
  const openRoom = useNet((s) => s.openRoom);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(code);
  if (!editing)
    return (
      <div className="join-code">
        <span>Game</span>
        <b className="code">{code}</b>
        <button
          type="button"
          className="btn small ghost"
          onClick={() => {
            setValue("");
            setEditing(true);
          }}
        >
          Change
        </button>
      </div>
    );
  const ok = isRoomCode(value);
  return (
    <form
      className="join-code"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        setEditing(false);
        openRoom({ kind: "seat", code: value });
      }}
    >
      <label className="field">
        <span>Game code</span>
        <input
          className="code-input"
          autoFocus
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="ABCD"
          maxLength={4}
          value={value}
          onChange={(e) =>
            setValue(normalizeRoomCode(e.target.value).slice(0, 4))
          }
        />
      </label>
      <button type="submit" className="btn primary" disabled={!ok}>
        Go
      </button>
    </form>
  );
}

// Seat recovery: the 4-digit code shown on the old phone, the TV or another player's phone.
export function ReclaimSeat({
  label,
  autoFocus = false,
}: {
  label: string;
  autoFocus?: boolean;
}) {
  const reclaimSeat = useNet((s) => s.reclaimSeat);
  const [code, setCode] = useState("");
  const ok = code.length === SEAT_CODE_DIGITS;
  return (
    <form
      className="reclaim"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) reclaimSeat(code);
      }}
    >
      <label className="field">
        <span>{label}</span>
        <span className="reclaim-row">
          <input
            inputMode="numeric"
            autoComplete="off"
            autoFocus={autoFocus}
            placeholder={"0".repeat(SEAT_CODE_DIGITS)}
            maxLength={SEAT_CODE_DIGITS}
            value={code}
            onChange={(e) =>
              setCode(
                normalizeDigits(e.target.value).slice(0, SEAT_CODE_DIGITS),
              )
            }
          />
          <button type="submit" className="btn" disabled={!ok}>
            Take my seat
          </button>
        </span>
      </label>
    </form>
  );
}

function JoinForm({ seats }: { seats: readonly SeatView[] }) {
  const prefs = useGame((s) => s.prefs);
  const join = useNet((s) => s.join);
  const taken = takenColors(seats);
  const [name, setName] = useState(prefs.name === "You" ? "" : prefs.name);
  const [picked, setPicked] = useState<PlayerColor>(prefs.color);
  const color = taken.has(picked)
    ? (PLAYER_COLORS.find((c) => !taken.has(c)) ?? picked)
    : picked;
  const full = PLAYER_COLORS.every((c) => taken.has(c));
  const trimmed = name.trim();
  return (
    <form
      className="join-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed && !full) join(trimmed, color);
      }}
    >
      <label className="field">
        <span>Your name</span>
        <input
          value={name}
          maxLength={MAX_NAME_LENGTH}
          placeholder="Name"
          autoComplete="nickname"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="field">
        <span>Your color</span>
        <ColorPicker value={color} taken={taken} onChange={setPicked} />
      </div>
      <button type="submit" className="btn primary" disabled={!trimmed || full}>
        {full ? "This game is full" : "Join"}
      </button>
    </form>
  );
}

// Game in progress and this device has no seat: pick yours and enter its code.
function SeatPicker({
  seats,
  tv,
}: {
  seats: readonly SeatView[];
  tv: boolean;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="seat-picker">
      <p className="prompt">
        This game has started. If you were playing, find your seat and enter its
        4-digit code.{" "}
        {tv
          ? "The host can show it on the TV."
          : "Anyone playing can show it from their menu."}
      </p>
      <ul className="seat-list">
        {seats.map((s) => (
          <li key={s.index}>
            <TokenIcon color={PLAYER_HEX[s.color]} />
            <span className="seat-name">{s.name}</span>
            {s.kind === "bot" ? (
              <span className="seat-kind">Bot</span>
            ) : picked === s.index ? (
              <ReclaimSeat label={`${s.name}'s seat code`} autoFocus />
            ) : (
              <button
                type="button"
                className="btn small"
                onClick={() => setPicked(s.index)}
              >
                This is me
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Join() {
  const route = useNet((s) => s.route);
  const room = useNet((s) => s.room);
  const connection = useNet((s) => s.connection);
  const closedReason = useNet((s) => s.closedReason);
  const leaveRoom = useNet((s) => s.leaveRoom);
  const code = route.kind === "local" ? "" : route.code;
  const missing =
    !room && connection === "closed" && closedReason === "no_room";

  return (
    <div className="menu">
      <div className="menu-card join-card">
        <div className="join-head">
          <h1 className="menu-title small">Join game</h1>
          <CodeField key={code} code={code} />
        </div>
        <ScreenTip beforeJoin />
        {missing && (
          <p className="notice">
            Couldn't find game <b>{code}</b>. Check the code and try again.
          </p>
        )}
        {room?.status === "lobby" && room.seats.length > 0 && (
          <div className="joined">
            <span className="hint">Already in:</span>
            {room.seats.map((st) => (
              <span key={st.index} className="pill">
                <span
                  className="dot"
                  style={{ background: PLAYER_HEX[st.color] }}
                />
                {st.name}
              </span>
            ))}
          </div>
        )}
        {room?.status === "lobby" && <JoinForm seats={room.seats} />}
        {room && room.status !== "lobby" && (
          <SeatPicker seats={room.seats} tv={room.tv} />
        )}
        <div className="join-foot">
          <button type="button" className="btn ghost small" onClick={leaveRoom}>
            Back to menu
          </button>
        </div>
      </div>
    </div>
  );
}
