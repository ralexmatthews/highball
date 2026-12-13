import { actor } from "../engine/index.ts";
import { STAND_IN_GRACE_MS } from "../net/protocol.ts";
import { useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { useNow } from "./hooks.ts";

// Online play: a seat whose turn it is has dropped off, or a bot is filling in for one.
export function StandInBanner({ tv = false }: { tv?: boolean }) {
  const game = useGame((s) => s.game);
  const room = useNet((s) => s.room);
  const role = useNet((s) => s.role);
  const awaySince = useNet((s) => s.awaySince);
  const setStandIn = useNet((s) => s.setStandIn);
  const mySeat = room?.you?.seatIndex ?? null;
  const actingId = game && game.phase.kind !== "gameOver" ? actor(game) : null;
  const acting = room?.seats.find(
    (s) => actingId !== null && s.playerId === actingId,
  );
  const away =
    !!acting &&
    acting.kind === "human" &&
    !acting.connected &&
    !acting.standIn &&
    acting.index !== mySeat;
  const now = useNow(away, 500);
  if (!room || !game) return null;

  const mine = mySeat === null ? null : room.seats[mySeat];
  if (mine?.standIn)
    return (
      <div className={`standin ${tv ? "tv" : ""}`} role="status">
        <span>A bot is playing for you.</span>
        <button
          type="button"
          className="btn primary small"
          onClick={() => setStandIn(mine.index, false)}
        >
          Take my seat back
        </button>
      </div>
    );

  if (!acting) return null;
  if (away) {
    const since = awaySince[acting.index];
    const left =
      since === undefined ? 0 : Math.max(0, STAND_IN_GRACE_MS - (now - since));
    const canAct = role === "host" || role === "seat";
    return (
      <div className={`standin waiting ${tv ? "tv" : ""}`} role="status">
        <span className="spinner" aria-hidden="true" />
        <span>Waiting for {acting.name} to reconnect…</span>
        {canAct &&
          (left === 0 ? (
            <button
              type="button"
              className="btn gold small"
              onClick={() => setStandIn(acting.index, true)}
            >
              Let a bot play for {acting.name}
            </button>
          ) : (
            <span className="standin-sub">
              Bot can take over in {Math.ceil(left / 1000)}s
            </span>
          ))}
      </div>
    );
  }
  if (acting.standIn && acting.index !== mySeat)
    return (
      <div className={`standin quiet ${tv ? "tv" : ""}`} role="status">
        <span>A bot is playing for {acting.name} until they're back.</span>
      </div>
    );
  return null;
}
