import {
  BOARD,
  getEdge,
  getRailroad,
  heading,
  otherEnd,
} from "../data/board.ts";
import { actor, forcedStep, getPlayer, legalSteps } from "../engine/index.ts";
import { stepAnchor } from "../render/shared.ts";
import { useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";
import { fanOut } from "./fanOut.ts";
import { RoadSwatch } from "./RoadSwatch.tsx";

const ARROW_PX = 48;
// Smallest angle between two arrows, in radians.
const ARROW_GAP = 0.95;

// Thumb-sized arrows around the train, one per move choice, fanned out so none overlap.
// They track the train on screen through pans, zooms and the trip overview.
export function StepArrows() {
  const game = useGame((s) => s.game);
  const me = useGame((s) => s.localPlayerId);
  const autoRoute = useGame((s) => s.autoRoute);
  const dispatch = useGame((s) => s.dispatch);
  const tilt = (useGame((s) => s.prefs.viewAngle) * Math.PI) / 180;
  if (
    !game ||
    !me ||
    autoRoute ||
    game.phase.kind !== "moving" ||
    actor(game) !== me ||
    forcedStep(game) !== null
  )
    return null;
  const at = getPlayer(game, me).at;
  const node = at === null ? null : BOARD.nodes[at];
  const edges = legalSteps(game);
  if (at === null || !node || edges.length === 0) return null;
  // Screen direction of each choice; tilting the board squashes north-south.
  const dirs = edges.map((eid) => {
    const far = BOARD.nodes[otherEnd(getEdge(eid), at)] ?? node;
    return Math.atan2((far.y - node.y) * Math.cos(tilt), far.x - node.x);
  });
  const spots = fanOut(dirs, ARROW_GAP);
  const gap = Math.min(ARROW_GAP, (2 * Math.PI) / edges.length);
  const radius = Math.max(62, (ARROW_PX / 2 + 6) / Math.sin(gap / 2));
  return (
    <div
      className="step-arrows"
      ref={(el) => {
        stepAnchor.el = el;
      }}
    >
      {/* The whole fan, for the destination pointer to keep clear of. */}
      <div
        className="step-arrows-hull"
        data-pointer-avoid
        style={{
          left: -radius - ARROW_PX / 2,
          top: -radius - ARROW_PX / 2,
          width: 2 * radius + ARROW_PX,
          height: 2 * radius + ARROW_PX,
        }}
      />
      {edges.map((eid, i) => {
        const road = getRailroad(getEdge(eid).railroad);
        const a = spots[i] ?? 0;
        return (
          <button
            key={eid}
            type="button"
            className="step-arrow"
            aria-label={`${road.code} toward ${heading(eid, at) ?? "the junction"}`}
            style={{
              left: Math.cos(a) * radius - ARROW_PX / 2,
              top: Math.sin(a) * radius - ARROW_PX / 2,
            }}
            onClick={() => {
              if (useNet.getState().pendingActionId) return;
              dispatch({ type: "step", player: me, edge: eid });
            }}
          >
            <RoadSwatch road={road} angle={dirs[i] ?? 0} />
          </button>
        );
      })}
    </div>
  );
}
