import { useState } from "react";
import { getCity } from "../data/cities.ts";
import {
  actor,
  currentPlayer,
  getPlayer,
  payout,
  targetCity,
  type GameState,
} from "../engine/index.ts";
import { PLAYER_HEX } from "../render/colors.ts";
import { useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { Dice } from "./Dice.tsx";
import { money } from "./format.ts";
import { GameOver, PlayerStrip, Toasts } from "./Hud.tsx";
import { roomUrl } from "./nav.ts";
import { RecoverHost, SeatCodes } from "./RoomSheet.tsx";
import { RoomMapStyleField } from "./MapStyleField.tsx";
import { ViewAngleField } from "./ViewAngleField.tsx";
import { StandInBanner } from "./StandIn.tsx";
import { actorStatus } from "./status.ts";

function tripText(game: GameState): string | null {
  const p = currentPlayer(game);
  const target = targetCity(p);
  if (!target) return null;
  if (p.declared)
    return `${p.name} has declared and is heading home to ${getCity(target).name}`;
  const from = p.origin;
  if (!from) return null;
  return `${p.name}: ${getCity(from).name} → ${getCity(target).name} · pays ${money(payout(from, target))}`;
}

function StatusBar({ game }: { game: GameState }) {
  const who = actor(game);
  const acting = who ? getPlayer(game, who) : null;
  const roller = game.lastRoll ? getPlayer(game, game.lastRoll.player) : null;
  if (game.phase.kind === "gameOver") return null;
  const trip = tripText(game);
  return (
    <div
      className="tv-status"
      style={{
        borderColor: acting ? PLAYER_HEX[acting.color] : undefined,
      }}
    >
      {game.lastRoll && (
        <div className="tv-roll">
          <Dice roll={game.lastRoll} />
          {roller && <span className="roll-who">{roller.name}</span>}
        </div>
      )}
      <div className="tv-status-text">
        <div className="tv-status-main">
          {acting && (
            <span
              className="dot"
              style={{ background: PLAYER_HEX[acting.color] }}
            />
          )}
          {acting ? actorStatus(game, acting) : ""}
        </div>
        {trip && <div className="tv-status-sub">{trip}</div>}
      </div>
    </div>
  );
}

function RoomChip() {
  const room = useNet((s) => s.room);
  const role = useNet((s) => s.role);
  const leaveRoom = useNet((s) => s.leaveRoom);
  const [open, setOpen] = useState(false);
  if (!room) return null;
  return (
    <div className="tv-room">
      <button
        type="button"
        className="tv-room-chip"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="lobby-label">Join</span>
        <b className="code">{room.code}</b>
      </button>
      {open && (
        <div className="tv-room-pop">
          <div className="lobby-url">
            {roomUrl(room.code).replace(/^https?:\/\//, "")}
          </div>
          {role === "host" ? (
            <>
              {room.hostRejoinCode && (
                <div className="host-code">
                  Host code <b className="code">{room.hostRejoinCode}</b>
                </div>
              )}
              <SeatCodes />
              <RoomMapStyleField value={room.config.mapStyle} />
            </>
          ) : (
            <RecoverHost />
          )}
          <ViewAngleField />
          <button type="button" className="btn small ghost" onClick={leaveRoom}>
            Leave this screen
          </button>
        </div>
      )}
    </div>
  );
}

// Board-only overlay for the shared TV: who's playing, what's happening, nothing to press.
export function TvHud() {
  const game = useGame((s) => s.game);
  if (!game) return null;
  return (
    <div className="hud tv-hud">
      <PlayerStrip game={game} className="tv" />
      <RoomChip />
      <Toasts game={game} />
      <div className="tv-bottom">
        <StandInBanner tv />
        <StatusBar game={game} />
      </div>
      {game.phase.kind === "gameOver" && <GameOver game={game} />}
    </div>
  );
}
