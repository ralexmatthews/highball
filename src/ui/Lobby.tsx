import { useState } from "react";
import {
  DECLARE_OPTIONS,
  MAX_PLAYERS,
  type PlayerColor,
} from "../engine/index.ts";
import {
  MAX_NAME_LENGTH,
  type RoomView,
  type SeatView,
} from "../net/protocol.ts";
import { PLAYER_HEX } from "../render/colors.ts";
import { useNet } from "../store/netStore.ts";
import { money } from "./format.ts";
import { ColorPicker } from "./Join.tsx";
import { RoomMapStyleField } from "./MapStyleField.tsx";
import { takenColors } from "./seats.ts";
import { roomUrl } from "./nav.ts";
import { Qr } from "./Qr.tsx";
import { RecoverHost } from "./RoomSheet.tsx";
import { TokenIcon } from "./TokenIcon.tsx";

function SeatList({
  seats,
  you = null,
  onRemove,
}: {
  seats: readonly SeatView[];
  you?: number | null;
  onRemove?: (index: number) => void;
}) {
  if (seats.length === 0)
    return <p className="hint seat-empty">Nobody has joined yet.</p>;
  return (
    <ul className="seat-list">
      {seats.map((s) => (
        <li key={s.index}>
          <TokenIcon color={PLAYER_HEX[s.color]} />
          <span className="seat-name">
            {s.name}
            {s.index === you && <span className="badge tiny">YOU</span>}
          </span>
          {s.kind === "bot" ? (
            <span className="seat-kind">Bot</span>
          ) : (
            <span
              className={`presence ${s.connected ? "on" : ""}`}
              title={s.connected ? "Connected" : "Not connected"}
            >
              {s.connected ? "Here" : "Away"}
            </span>
          )}
          {onRemove && (
            <button
              type="button"
              className="btn small ghost"
              aria-label={`Remove ${s.name}`}
              onClick={() => onRemove(s.index)}
            >
              ✕
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function JoinInfo({ code }: { code: string }) {
  const url = roomUrl(code);
  return (
    <div className="lobby-join">
      <Qr value={url} label={`QR code to join game ${code}`} />
      <div className="lobby-join-text">
        <div className="lobby-label">Join on your phone</div>
        <div className="big-code" aria-label={`Game code ${code}`}>
          {code}
        </div>
        <div className="lobby-url">{url.replace(/^https?:\/\//, "")}</div>
      </div>
    </div>
  );
}

function startBlocker(room: RoomView): string | null {
  if (room.seats.length < 2) return "Need at least 2 players.";
  if (!room.seats.some((s) => s.kind === "human"))
    return "Need at least one player on a phone.";
  return null;
}

// The host's screen (TV or iPad) before the game starts.
export function Lobby({ room }: { room: RoomView }) {
  const configure = useNet((s) => s.configure);
  const addBot = useNet((s) => s.addBot);
  const removeSeat = useNet((s) => s.removeSeat);
  const start = useNet((s) => s.start);
  const leaveRoom = useNet((s) => s.leaveRoom);
  const blocker = startBlocker(room);
  const full = room.seats.length >= MAX_PLAYERS;
  return (
    <div className="menu lobby tv-screen">
      <div className="menu-card lobby-card">
        <JoinInfo code={room.code} />
        <div className="lobby-side">
          <h2 className="lobby-h">
            Players{" "}
            <small>
              {room.seats.length}/{MAX_PLAYERS}
            </small>
          </h2>
          <SeatList seats={room.seats} onRemove={removeSeat} />
          <button
            type="button"
            className="btn small"
            disabled={full}
            onClick={addBot}
          >
            Add bot
          </button>
          <div className="lobby-settings">
            <div className="field">
              <span>Win with</span>
              <div className="seg">
                {DECLARE_OPTIONS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className={amt === room.config.declareAmount ? "on" : ""}
                    onClick={() => configure({ declareAmount: amt })}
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
                    className={room.config.speed === sp ? "on" : ""}
                    onClick={() => configure({ speed: sp })}
                  >
                    {sp === "normal" ? "Normal" : "Fast"}
                  </button>
                ))}
              </div>
            </div>
            <RoomMapStyleField value={room.config.mapStyle} />
          </div>
          <div className="lobby-start">
            <button
              type="button"
              className="btn primary big"
              disabled={blocker !== null}
              onClick={start}
            >
              Start game
            </button>
            {blocker && <span className="hint">{blocker}</span>}
          </div>
        </div>
        <div className="lobby-foot">
          {room.hostRejoinCode && (
            <span className="host-code">
              Host code <b className="code">{room.hostRejoinCode}</b>
              <span className="hint">
                Write this down in case this screen closes.
              </span>
            </span>
          )}
          <button type="button" className="btn small ghost" onClick={leaveRoom}>
            Close game
          </button>
        </div>
      </div>
    </div>
  );
}

// A TV or spectator that isn't the host, before the game starts.
export function TvWaiting({ room }: { room: RoomView }) {
  const leaveRoom = useNet((s) => s.leaveRoom);
  return (
    <div className="menu lobby tv-screen">
      <div className="menu-card lobby-card">
        <JoinInfo code={room.code} />
        <div className="lobby-side">
          <h2 className="lobby-h">Players</h2>
          <SeatList seats={room.seats} />
          <p className="prompt">
            {room.hostConnected
              ? "Waiting for the host to start the game…"
              : "The host screen is offline. Waiting for it to come back…"}
          </p>
        </div>
        <div className="lobby-foot">
          <RecoverHost />
          <button type="button" className="btn small ghost" onClick={leaveRoom}>
            Back to menu
          </button>
        </div>
      </div>
    </div>
  );
}

function EditSeat({ room, seat }: { room: RoomView; seat: SeatView }) {
  const editSeat = useNet((s) => s.editSeat);
  const [name, setName] = useState(seat.name);
  const trimmed = name.trim();
  return (
    <form
      className="join-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed && trimmed !== seat.name) editSeat({ name: trimmed });
      }}
    >
      <label className="field">
        <span>Your name</span>
        <span className="row">
          <input
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="submit"
            className="btn small"
            disabled={!trimmed || trimmed === seat.name}
          >
            Save
          </button>
        </span>
      </label>
      <div className="field">
        <span>Your color</span>
        <ColorPicker
          value={seat.color}
          taken={takenColors(room.seats, seat.index)}
          onChange={(color: PlayerColor) => editSeat({ color })}
        />
      </div>
    </form>
  );
}

// A phone holding a seat, before the game starts.
export function SeatLobby({ room }: { room: RoomView }) {
  const leaveSeat = useNet((s) => s.leaveSeat);
  const you = room.you;
  const seat = you ? room.seats[you.seatIndex] : undefined;
  if (!you || !seat) return null;
  return (
    <div className="menu">
      <div className="menu-card seat-lobby">
        <div className="seat-lobby-me">
          <div className="seat-lobby-title">
            <TokenIcon color={PLAYER_HEX[seat.color]} />
            <h1 className="menu-title small">You're in!</h1>
          </div>
          <EditSeat key={seat.index} room={room} seat={seat} />
          <div>
            <button
              type="button"
              className="btn small ghost"
              onClick={leaveSeat}
            >
              Leave seat
            </button>
          </div>
        </div>
        <div className="seat-lobby-room">
          <div className="lobby-label">
            Game <b className="code">{room.code}</b>
          </div>
          <SeatList seats={room.seats} you={you.seatIndex} />
          <p className="prompt waiting">
            <span className="spinner dark" aria-hidden="true" />
            {room.hostConnected
              ? "Waiting for the host to start…"
              : "The host screen is offline. Waiting for it to come back…"}
          </p>
          <p className="hint">
            Your seat code is <b className="code">{you.rejoinCode}</b>. Use it
            to get back in from another phone.
          </p>
        </div>
      </div>
    </div>
  );
}
