import { useState } from "react";
import { getCity, type City } from "../data/cities.ts";
import {
  feesOwed,
  payout,
  targetCity,
  type GameState,
} from "../engine/index.ts";
import { useGame } from "../store/gameStore.ts";
import { money } from "./format.ts";
import { ChevronIcon } from "./icons.tsx";
import { RouteToggle } from "./NavButton.tsx";

const name = (c: City | null) => (c ? getCity(c).name : "—");

// Your trip as one tap-to-open line: payoff, fees due and the map views open beneath it.
export function TripChip({ game }: { game: GameState }) {
  const viewer = useGame((s) => s.localPlayerId);
  const overview = useGame((s) => s.overview);
  const toggleOverview = useGame((s) => s.toggleOverview);
  const [open, setOpen] = useState(false);
  const me = game.players.find((p) => p.id === viewer);
  const target = me ? targetCity(me) : null;
  if (!me || !target || me.out) return null;
  const from = me.declaredFrom ?? me.origin;
  const myTurn = game.players[game.current]?.id === me.id;
  const owed = feesOwed(game, me.id).reduce((a, d) => a + d.amount, 0);
  const routable =
    myTurn && ["move", "moving", "bonus"].includes(game.phase.kind);
  return (
    <div className={`trip-chip${open ? " open" : ""}`} data-pointer-avoid>
      <button
        type="button"
        className="trip-chip-line"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {me.declared ? (
          <span>
            <span className="badge">Declared</span> → <b>{name(me.home)}</b>
          </span>
        ) : (
          <span>
            {from && <>{name(from)} → </>}
            <b>{name(target)}</b>
          </span>
        )}
        <ChevronIcon open={open} />
      </button>
      {open && (
        <div className="trip-chip-body">
          {me.declared ? (
            <div className="trip-sub">
              Need {money(game.options.declareAmount)} on arrival · alternate{" "}
              {name(me.destination)}
            </div>
          ) : (
            from && (
              <div className="trip-sub">
                Payoff {money(payout(from, target))}
              </div>
            )
          )}
          {owed > 0 && (
            <div className="fees-due">Fees due on arrival: {money(owed)}</div>
          )}
          <button
            type="button"
            className={`btn small${overview ? " on" : ""}`}
            aria-pressed={overview}
            onClick={toggleOverview}
          >
            {overview ? "Back to my train" : "Show trip on map"}
          </button>
          {routable && <RouteToggle />}
        </div>
      )}
    </div>
  );
}
