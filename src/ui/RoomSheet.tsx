import { useState } from "react";
import { normalizeDigits } from "../net/codes.ts";
import { HOST_CODE_DIGITS } from "../net/protocol.ts";
import { PLAYER_HEX } from "../render/colors.ts";
import { useNet } from "../store/netStore.ts";

// Room details and recovery codes, shown in the in-game menu on a phone.
export function RoomSheet() {
  const room = useNet((s) => s.room);
  const leaveRoom = useNet((s) => s.leaveRoom);
  if (!room) return null;
  const you = room.you;
  return (
    <div className="room-sheet">
      <dl className="codes">
        <dt>Game code</dt>
        <dd className="code">{room.code}</dd>
        {you && (
          <>
            <dt>Your seat code</dt>
            <dd className="code">{you.rejoinCode}</dd>
          </>
        )}
        {room.hostRejoinCode && (
          <>
            <dt>Host code</dt>
            <dd className="code">{room.hostRejoinCode}</dd>
          </>
        )}
      </dl>
      <p className="hint">
        If this phone dies, open the game on another one, enter game code{" "}
        <b>{room.code}</b>
        {you && (
          <>
            {" "}
            and seat code <b>{you.rejoinCode}</b>
          </>
        )}
        . If the TV closes, the host code gets its controls back.
      </p>
      <button type="button" className="btn" onClick={leaveRoom}>
        Leave game
      </button>
      <p className="hint">
        Leaving keeps your seat. You can rejoin from the main menu.
      </p>
    </div>
  );
}

// Host only: each seat's rejoin code, hidden until tapped.
export function SeatCodes() {
  const room = useNet((s) => s.room);
  const codes = useNet((s) => s.revealedCodes);
  const revealCodes = useNet((s) => s.revealCodes);
  const [shown, setShown] = useState<Set<number>>(() => new Set());
  if (!room) return null;
  if (!codes)
    return (
      <button type="button" className="btn small" onClick={revealCodes}>
        Seat codes
      </button>
    );
  return (
    <ul className="seat-codes">
      {room.seats
        .filter((s) => s.kind === "human")
        .map((s) => {
          const code = codes.find((c) => c.index === s.index)?.rejoinCode;
          const on = shown.has(s.index);
          return (
            <li key={s.index}>
              <span
                className="dot"
                style={{ background: PLAYER_HEX[s.color] }}
              />
              <span className="seat-codes-name">{s.name}</span>
              <button
                type="button"
                className={`btn small ${on ? "" : "ghost"}`}
                onClick={() =>
                  setShown((prev) => {
                    const next = new Set(prev);
                    if (on) next.delete(s.index);
                    else next.add(s.index);
                    return next;
                  })
                }
              >
                {on ? (
                  <span className="code">{code ?? "—"}</span>
                ) : (
                  "Tap to reveal"
                )}
              </button>
            </li>
          );
        })}
    </ul>
  );
}

// For a TV that lost its host role: enter the 6-digit host code to get the controls back.
export function RecoverHost() {
  const reclaimHost = useNet((s) => s.reclaimHost);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  if (!open)
    return (
      <button
        type="button"
        className="btn small ghost recover-host"
        onClick={() => setOpen(true)}
      >
        Recover host controls
      </button>
    );
  return (
    <form
      className="recover-host open"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === HOST_CODE_DIGITS) reclaimHost(code);
      }}
    >
      <label className="field">
        <span>Host code</span>
        <input
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          placeholder={"0".repeat(HOST_CODE_DIGITS)}
          maxLength={HOST_CODE_DIGITS}
          value={code}
          onChange={(e) =>
            setCode(normalizeDigits(e.target.value).slice(0, HOST_CODE_DIGITS))
          }
        />
      </label>
      <button
        type="submit"
        className="btn primary small"
        disabled={code.length !== HOST_CODE_DIGITS}
      >
        Recover
      </button>
      <button
        type="button"
        className="btn small ghost"
        onClick={() => setOpen(false)}
      >
        Cancel
      </button>
    </form>
  );
}
