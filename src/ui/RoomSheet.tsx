import { Fragment, useState } from "react";
import { normalizeDigits } from "../net/codes.ts";
import { HOST_CODE_DIGITS, type RoomView } from "../net/protocol.ts";
import type { PlayerId } from "../engine/index.ts";
import { useNet } from "../store/netStore.ts";
import { seatCode } from "./seats.ts";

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
        .{room.tv && " If the TV closes, the host code gets its controls back."}
      </p>
      {!room.tv && <SeatCodes room={room} />}
      <button type="button" className="btn" onClick={leaveRoom}>
        Leave game
      </button>
      <p className="hint">
        Leaving keeps your seat. You can rejoin from the main menu.
      </p>
    </div>
  );
}

// Without a TV to show them on, any player can look up everyone's rejoin codes.
function SeatCodes({ room }: { room: RoomView }) {
  const codes = useNet((s) => s.revealedCodes);
  const revealCodes = useNet((s) => s.revealCodes);
  if (!codes)
    return (
      <button type="button" className="btn small" onClick={revealCodes}>
        Show everyone's seat codes
      </button>
    );
  return (
    <dl className="codes">
      {codes.map((c) => (
        <Fragment key={c.index}>
          <dt>{room.seats[c.index]?.name}</dt>
          <dd className="code">{c.rejoinCode}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

// Host only: one player's rejoin code, hidden until asked for.
export function SeatCodePop({ playerId }: { playerId: PlayerId }) {
  const room = useNet((s) => s.room);
  const codes = useNet((s) => s.revealedCodes);
  const revealCodes = useNet((s) => s.revealCodes);
  const [shown, setShown] = useState(false);
  const seat = room ? seatCode(room.seats, codes, playerId) : null;
  if (!seat) return null;
  return (
    <div className="seat-code-pop">
      <span className="lobby-label">Seat code</span>
      {shown ? (
        <b className="code">{seat.code ?? "…"}</b>
      ) : (
        <button
          type="button"
          className="btn small"
          onClick={() => {
            if (!codes) revealCodes();
            setShown(true);
          }}
        >
          Show code
        </button>
      )}
      <span className="hint">
        Enter it on another phone to take this seat back.
      </span>
    </div>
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
