import { useState } from "react";
import { getEdge, getRailroad, heading, otherEnd } from "../data/board.ts";
import {
  actor,
  forcedStep,
  getPlayer,
  legalSteps,
  movesThisTurn,
  ownRouteDiffers,
  stepExtraFee,
  targetNode,
  type GameState,
  type Player,
} from "../engine/index.ts";
import { useGame } from "../store/gameStore.ts";
import { money } from "./format.ts";
import { useBusy } from "./hooks.ts";
import { ChevronIcon, DiceIcon } from "./icons.tsx";
import { RoadSwatch } from "./RoadSwatch.tsx";
import { rollButton } from "./rollStage.ts";

export function RouteToggle({ short = false }: { short?: boolean }) {
  const showRoute = useGame((s) => s.showRoute);
  const autoRoute = useGame((s) => s.autoRoute);
  const toggleRoute = useGame((s) => s.toggleRoute);
  if (autoRoute) return null;
  return (
    <button type="button" className="btn small" onClick={toggleRoute}>
      {short
        ? showRoute
          ? "Hide suggested"
          : "Suggested route"
        : showRoute
          ? "Hide suggested route"
          : "Show suggested route"}
    </button>
  );
}

function RouteOptions({ game, p }: { game: GameState; p: Player }) {
  const dispatch = useGame((s) => s.dispatch);
  const autoRoute = useGame((s) => s.autoRoute);
  const setAutoRoute = useGame((s) => s.setAutoRoute);
  const forced = forcedStep(game);
  if (forced !== null || autoRoute)
    return (
      <>
        <div className="hint">
          {autoRoute ? "Following the highlighted route…" : "Moving…"}
        </div>
        <RouteToggle />
      </>
    );
  const target = targetNode(p);
  const ownRoute = target !== null && ownRouteDiffers(game, p.id, target);
  return (
    <>
      {ownRoute ? (
        <>
          <button
            type="button"
            className="btn small"
            onClick={() => setAutoRoute("suggested")}
          >
            Auto suggested route
          </button>
          <button
            type="button"
            className="btn small"
            onClick={() => setAutoRoute("own")}
          >
            Auto my routes
          </button>
          <RouteToggle />
        </>
      ) : (
        <div className="row">
          <button
            type="button"
            className="btn small"
            onClick={() => setAutoRoute("suggested")}
          >
            Auto-route
          </button>
          <RouteToggle short />
        </div>
      )}
      <div className="options">
        {legalSteps(game).map((eid) => {
          const e = getEdge(eid);
          const road = getRailroad(e.railroad);
          const toward = heading(eid, p.at ?? otherEnd(e, e.a));
          const fee = stepExtraFee(game, p.id, eid);
          const owner = game.owners[e.railroad];
          const ownerP = owner ? getPlayer(game, owner) : null;
          const feeKind =
            fee.payee === null
              ? "yours"
              : fee.extra === 0
                ? "covered"
                : "unpaid";
          const feeText =
            feeKind === "yours"
              ? "Yours"
              : feeKind === "covered"
                ? "Covered"
                : `${money(fee.extra)} ${fee.payee === "bank" ? "bank" : `→ ${ownerP?.name ?? ""}`}`;
          // Screen direction of the first step; map y and screen y both point south.
          const fromA = p.at === e.a;
          const angle = Math.atan2(
            fromA ? e.by - e.ay : e.ay - e.by,
            fromA ? e.bx - e.ax : e.ax - e.bx,
          );
          return (
            <button
              key={eid}
              type="button"
              className="option"
              onClick={() =>
                dispatch({ type: "step", player: p.id, edge: eid })
              }
            >
              <RoadSwatch road={road} angle={angle} />
              <span className="opt-stack">
                <span className="opt-main">
                  {road.code} → {toward ?? "junction"}
                </span>
                <span className={`opt-sub ${feeKind}`}>{feeText}</span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

// Bottom-right: the roll button while there's a roll to make, then the moves left, which
// opens the move list and route tools.
export function NavButton() {
  const game = useGame((s) => s.game);
  const me = useGame((s) => s.localPlayerId);
  if (!game || !me || actor(game) !== me) return null;
  const p = getPlayer(game, me);
  // Fresh open/closed state for each phase and turn.
  return (
    <NavFor key={`${game.turnNumber}:${game.phase.kind}`} game={game} p={p} />
  );
}

function NavFor({ game, p }: { game: GameState; p: Player }) {
  const dispatch = useGame((s) => s.dispatch);
  const busy = useBusy();
  const [open, setOpen] = useState(false);
  const roll = rollButton(game, p);
  if (roll)
    return (
      <div className="nav" data-pointer-avoid>
        <button
          type="button"
          className={`nav-roll${roll.red ? " red" : ""}`}
          disabled={busy}
          onClick={() => dispatch(roll.action)}
        >
          <DiceIcon />
          {roll.label}
        </button>
      </div>
    );
  if (game.phase.kind !== "moving") return null;
  const left = movesThisTurn(game, p.id);
  const { bonusDue, bonusTaken, movesLeft, red } = game.turn;
  // Arriving early gives up the dice moves but not the bonus, so the split still matters.
  const bonus =
    bonusDue && !bonusTaken
      ? red === null
        ? "Bonus due"
        : `${movesLeft} + ${red} bonus`
      : null;
  return (
    <div className="nav" data-pointer-avoid>
      {open && (
        <div className="nav-pop">
          <div className="prompt">
            <b>{left}</b> {left === 1 ? "move" : "moves"} left
            {bonus && <span className="badge">{bonus}</span>}
          </div>
          <fieldset className="controls" disabled={busy}>
            <RouteOptions game={game} p={p} />
          </fieldset>
        </div>
      )}
      <button
        type="button"
        className={`nav-moves${open ? " on" : ""}`}
        aria-expanded={open}
        aria-label={`${left} ${left === 1 ? "move" : "moves"} left. Route options`}
        onClick={() => setOpen(!open)}
      >
        <span className="nav-count">{left}</span>
        <span className="nav-unit">{left === 1 ? "move" : "moves"}</span>
        {/* The list opens upward, so the chevron points up while closed. */}
        <ChevronIcon open={!open} />
        {bonus && <span className="nav-bonus" />}
      </button>
    </div>
  );
}
