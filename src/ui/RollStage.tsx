import { useEffect, useState } from "react";
import type { RollRecord } from "../engine/index.ts";
import { DiceLayer } from "../render/DiceLayer.tsx";
import { useGame } from "../store/gameStore.ts";
import { revealOf, revealPending } from "./rollStage.ts";

// How long a finished roll stays up, counting the ~1 s throw: plain dice, then a destination.
const DICE_MS = 2200;
const REVEAL_MS = 4200;

function rolled(roll: RollRecord): number[] {
  return [...(roll.white ?? []), ...(roll.red === null ? [] : [roll.red])];
}

// Dice and the destination reveal, front and center. The phone shows only the viewer's own
// rolls; the TV (`everyone`) shows every player's home and destination rolls.
export function RollStage({ everyone = false }: { everyone?: boolean }) {
  const game = useGame((s) => s.game);
  const viewer = useGame((s) => s.localPlayerId);
  const roll = game?.lastRoll ?? null;
  // A roll already on the board when this mounts (a reload, a rejoin) isn't replayed.
  const [done, setDone] = useState(roll?.seq ?? 0);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  const reveal = game && roll ? revealOf(game, roll, viewer) : null;
  const relevant =
    roll !== null && (everyone ? reveal !== null : roll.player === viewer);
  const pending =
    game !== null &&
    roll !== null &&
    reveal !== null &&
    revealPending(game, roll);
  const seq = roll?.seq ?? 0;
  const hold = reveal ? REVEAL_MS : DICE_MS;

  useEffect(() => {
    if (!relevant || pending || done === seq) return;
    const t = setTimeout(() => setDone(seq), hold);
    return () => clearTimeout(t);
  }, [relevant, pending, done, seq, hold]);

  const shown = game && roll && relevant && done !== seq ? roll : null;
  // A city roll always comes straight after its region roll, whose reveal is still up.
  const follows = shown?.city !== undefined;
  const values = shown ? rolled(shown) : [];
  // DiceLayer must keep its place in the tree: remounting it builds a new WebGL context.
  return (
    <>
      {shown && (
        <div
          className={`roll-stage${reveal ? " has-reveal" : ""}${reveal?.pick ? " pick" : ""}`}
          aria-live="polite"
        >
          <div
            ref={setSlot}
            className="dice-slot"
            role="img"
            aria-label={`Rolled ${values.join(", ")}`}
            style={{
              width: `calc(${values.length * 1.25 - 0.25} * var(--die))`,
            }}
          />
          {reveal && (
            <div key={seq} className={`reveal${follows ? " follows" : ""}`}>
              <div className="reveal-lead">{reveal.lead}</div>
              <div className="reveal-title">{reveal.title}</div>
              {reveal.sub && <div className="reveal-sub">{reveal.sub}</div>}
            </div>
          )}
        </div>
      )}
      {/* Thrown from the roll button on a phone; up from the player bar on the TV. */}
      <DiceLayer
        roll={shown}
        slot={slot}
        from={everyone ? [-0.5, -1] : [1, -0.8]}
      />
    </>
  );
}
