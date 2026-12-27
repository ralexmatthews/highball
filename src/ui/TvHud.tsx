import { useState } from "react";
import {
  actor,
  getPlayer,
  type GameState,
  type PlayerId,
} from "../engine/index.ts";
import { PLAYER_HEX } from "../render/colors.ts";
import { useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { Dice } from "./Dice.tsx";
import { GameOver, Toasts } from "./Hud.tsx";
import { TargetIcon } from "./icons.tsx";
import { roomUrl } from "./nav.ts";
import { RecoverHost, SeatCodePop } from "./RoomSheet.tsx";
import { RoomMapStyleField } from "./MapStyleField.tsx";
import { ViewAngleField } from "./ViewAngleField.tsx";
import { StandInBanner } from "./StandIn.tsx";
import { DestPointer } from "./DestPointer.tsx";
import { TvPlayerBar } from "./TvPlayerBar.tsx";
import { actorStatus } from "./status.ts";
import { RollStage } from "./RollStage.tsx";

function StatusBar({ game }: { game: GameState }) {
  const who = actor(game);
  const acting = who ? getPlayer(game, who) : null;
  const roller = game.lastRoll ? getPlayer(game, game.lastRoll.player) : null;
  if (game.phase.kind === "gameOver") return null;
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
              <RoomMapStyleField value={room.config.mapStyle} />
            </>
          ) : (
            room.tv && <RecoverHost />
          )}
          <ViewAngleField />
          <button type="button" className="btn small ghost" onClick={leaveRoom}>
            Leave this screen
          </button>
        </div>
      )}
      <Recenter />
    </div>
  );
}

// Shown once the map has been moved off the train; the camera also returns on its own.
function Recenter() {
  const free = useGame((s) => s.cameraFree);
  const requestFocus = useGame((s) => s.requestFocus);
  if (!free) return null;
  return (
    <button type="button" className="tv-recenter" onClick={requestFocus}>
      <TargetIcon />
      Follow train
    </button>
  );
}

// Board overlay for the shared TV: what's happening now and every player's ticket.
export function TvHud() {
  const game = useGame((s) => s.game);
  const host = useNet((s) => s.role === "host");
  const [picked, setPicked] = useState<PlayerId | null>(null);
  if (!game) return null;
  return (
    <div className="hud tv-hud">
      <div className="tv-top" data-pointer-avoid>
        <StatusBar game={game} />
        <Toasts everyone />
      </div>
      <RoomChip />
      <div className="tv-bottom">
        <StandInBanner tv />
      </div>
      <DestPointer game={game} tv />
      <TvPlayerBar
        game={game}
        picked={host ? picked : null}
        onPick={host ? setPicked : undefined}
        panel={picked && <SeatCodePop key={picked} playerId={picked} />}
      />
      <RollStage everyone />
      {game.phase.kind === "gameOver" && <GameOver game={game} />}
    </div>
  );
}
