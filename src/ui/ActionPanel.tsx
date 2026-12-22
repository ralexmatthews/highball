import { useState } from "react";
import { getRailroad } from "../data/board.ts";
import { getCity, type City } from "../data/cities.ts";
import { REGION_IDS, REGIONS } from "../data/regions.ts";
import {
  actor,
  AUCTION_INCREMENT,
  bankSalePrice,
  canDeclare,
  atHome,
  currentPlayer,
  getPlayer,
  nextMinBid,
  ownedRailroads,
  payout,
  targetCity,
  type GameState,
  type Player,
} from "../engine/index.ts";
import { PLAYER_HEX } from "../render/colors.ts";
import { useGame } from "../store/gameStore.ts";
import { money } from "./format.ts";
import { RoadSwatch } from "./RoadSwatch.tsx";
import { actorStatus } from "./status.ts";
import { useBusy } from "./hooks.ts";
import { ChevronIcon } from "./icons.tsx";

function cityName(id: City | null): string {
  return id ? getCity(id).name : "—";
}

// Another player's trip, under their status line.
function TripInfo({ p, declareAmount }: { p: Player; declareAmount: number }) {
  const target = targetCity(p);
  if (!target) return null;
  const from = p.declaredFrom ?? p.origin;
  return (
    <div className="trip">
      {p.declared ? (
        <>
          <div className="trip-route">
            <span className="badge">Declared</span> Heading home to{" "}
            <b>{cityName(p.home)}</b>
          </div>
          <div className="trip-sub">
            Needs {money(declareAmount)} on arrival · alternate{" "}
            {cityName(p.destination)}
          </div>
        </>
      ) : (
        <>
          <div className="trip-route">
            {cityName(from)} → <b>{cityName(target)}</b>
          </div>
          {from && (
            <div className="trip-sub">Payoff {money(payout(from, target))}</div>
          )}
        </>
      )}
    </div>
  );
}

function AuctionBid({ game, me }: { game: GameState; me: Player }) {
  const dispatch = useGame((s) => s.dispatch);
  const dropOut = useGame((s) => s.dropOutOfAuction);
  const ph = game.phase;
  const min = ph.kind === "auction" ? nextMinBid(ph) : 0;
  const [amount, setAmount] = useState(min);
  if (ph.kind !== "auction") return null;
  const bid = Math.max(amount, min);
  const r = getRailroad(ph.railroad);
  return (
    <>
      <div className="prompt">
        {getPlayer(game, ph.seller).name} is auctioning the <b>{r.name}</b>{" "}
        (list {money(r.price)})
      </div>
      <div className="hint">
        High bid:{" "}
        {ph.highBid
          ? `${money(ph.highBid)} by ${getPlayer(game, ph.highBidder ?? "").name}`
          : "none"}{" "}
        · you have {money(me.cash)}
      </div>
      <div className="stepper">
        <button
          type="button"
          className="btn small"
          onClick={() => setAmount(Math.max(min, bid - AUCTION_INCREMENT))}
        >
          −
        </button>
        <span className="stepper-value">{money(bid)}</span>
        <button
          type="button"
          className="btn small"
          onClick={() => setAmount(bid + AUCTION_INCREMENT)}
        >
          +
        </button>
      </div>
      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={bid > me.cash}
          onClick={() => dispatch({ type: "bid", player: me.id, amount: bid })}
        >
          Bid {money(bid)}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => dispatch({ type: "passBid", player: me.id })}
        >
          Pass
        </button>
      </div>
      <button type="button" className="btn small" onClick={dropOut}>
        Drop out of this auction
      </button>
    </>
  );
}

// Only phases with a decision to make get the card; rolls go through the nav button.
function needsCard(game: GameState, p: Player): boolean {
  switch (game.phase.kind) {
    case "startTrip":
      return canDeclare(game, p.id);
    case "chooseRegion":
    case "debt":
    case "auction":
      return true;
    default:
      return false;
  }
}

function HumanControls({ game, p }: { game: GameState; p: Player }) {
  const dispatch = useGame((s) => s.dispatch);
  const ph = game.phase;
  const id = p.id;
  switch (ph.kind) {
    case "startTrip":
      if (!canDeclare(game, id)) return null;
      return (
        <>
          <div className="prompt">
            {atHome(p)
              ? "You're home with enough cash to win."
              : `You can declare for ${cityName(p.home)}, or roll a destination as usual.`}
          </div>
          <button
            type="button"
            className="btn gold"
            onClick={() => dispatch({ type: "declare", player: id })}
          >
            {atHome(p) ? "Declare & win!" : `Declare for ${cityName(p.home)}`}
          </button>
        </>
      );
    case "chooseRegion":
      return (
        <>
          <div className="prompt">
            You rolled your own region ({REGIONS[ph.rolled].name}). Pick any
            region:
          </div>
          <div className="options">
            {REGION_IDS.map((r) => (
              <button
                key={r}
                type="button"
                className="option"
                onClick={() =>
                  dispatch({ type: "pickRegion", player: id, region: r })
                }
              >
                <span
                  className="road-chip"
                  style={{ background: REGIONS[r].fill }}
                />
                <span className="opt-main">{REGIONS[r].name}</span>
              </button>
            ))}
          </div>
        </>
      );
    case "debt": {
      const owed = ph.owed.reduce((a, d) => a + d.amount, 0);
      return (
        <>
          <div className="prompt">
            You owe {money(owed)} but have {money(p.cash)}. Sell a railroad:
          </div>
          <div className="hint">
            At auction the other players can bid it up; the bank pays half price
            and keeps it from them.
          </div>
          <div className="options">
            {ownedRailroads(game, id).map((rid) => {
              const r = getRailroad(rid);
              const half = money(bankSalePrice(rid));
              return (
                <div key={rid} className="option sale">
                  <div className="sale-head">
                    <RoadSwatch road={r} />
                    <span className="opt-main">
                      {r.code} <small>{r.name}</small>
                    </span>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn small"
                      onClick={() =>
                        dispatch({
                          type: "sellRailroad",
                          player: id,
                          railroad: rid,
                        })
                      }
                    >
                      Auction
                    </button>
                    <button
                      type="button"
                      className="btn small"
                      onClick={() =>
                        dispatch({
                          type: "sellToBank",
                          player: id,
                          railroad: rid,
                        })
                      }
                    >
                      Bank {half}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      );
    }
    case "auction":
      return (
        <AuctionBid
          key={`${ph.railroad}-${ph.highBid ?? 0}`}
          game={game}
          me={p}
        />
      );
    default:
      return null;
  }
}

export function ActionPanel() {
  const game = useGame((s) => s.game);
  const localPlayerId = useGame((s) => s.localPlayerId);
  const busy = useBusy();
  if (!game) return null;
  const who = actor(game);
  const acting = who ? getPlayer(game, who) : null;
  if (!acting || acting.id !== localPlayerId || !needsCard(game, acting))
    return null;
  return (
    <aside className="panel" data-pointer-avoid>
      <fieldset className="controls" disabled={busy}>
        <HumanControls game={game} p={acting} />
      </fieldset>
    </aside>
  );
}

export function TurnStatus() {
  const game = useGame((s) => s.game);
  const localPlayerId = useGame((s) => s.localPlayerId);
  const who = game && actor(game);
  if (!who || who === localPlayerId) return null;
  return (
    <StatusCard key={game.current} game={game} acting={getPlayer(game, who)} />
  );
}

// Someone else is acting: one line saying so, which opens to their trip and yours.
function StatusCard({ game, acting }: { game: GameState; acting: Player }) {
  const [open, setOpen] = useState(false);
  const turnPlayer = currentPlayer(game);
  return (
    <aside className="panel status" data-pointer-avoid>
      <button
        type="button"
        className="status-line"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span
          className="turn-dot"
          style={{ background: PLAYER_HEX[acting.color] }}
        />
        <span className="status-text">{actorStatus(game, acting)}</span>
        <ChevronIcon open={open} />
      </button>
      {open && (
        <div className="status-body">
          {acting.id === turnPlayer.id && (
            <TripInfo p={acting} declareAmount={game.options.declareAmount} />
          )}
        </div>
      )}
    </aside>
  );
}
