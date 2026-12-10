import { Fragment, useState } from "react";
import { getEdge, getRailroad, heading, otherEnd } from "../data/board.ts";
import { getCity, type City } from "../data/cities.ts";
import { REGION_IDS, REGIONS } from "../data/regions.ts";
import {
  actor,
  AUCTION_INCREMENT,
  auctionMinBid,
  bankRailroads,
  canBuyRailroad,
  canBuyTrain,
  canDeclare,
  atHome,
  currentPlayer,
  EXPRESS_PRICE,
  feesOwed,
  forcedStep,
  getPlayer,
  legalSteps,
  nextMinBid,
  ownedRailroads,
  payout,
  stepExtraFee,
  SUPERCHIEF_PRICE,
  targetCity,
  type Action,
  type GameState,
  type Player,
  type TrainKind,
} from "../engine/index.ts";
import { PLAYER_HEX } from "../render/colors.ts";
import { useGame } from "../store/gameStore.ts";
import { Dice } from "./Dice.tsx";
import { money } from "./format.ts";
import { RoadSwatch } from "./RoadSwatch.tsx";

function cityName(id: City | null): string {
  return id ? getCity(id).name : "—";
}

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
            Need {money(declareAmount)} on arrival · alternate{" "}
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

function RouteToggle() {
  const showRoute = useGame((s) => s.showRoute);
  const autoRoute = useGame((s) => s.autoRoute);
  const toggleRoute = useGame((s) => s.toggleRoute);
  if (autoRoute) return null;
  return (
    <button type="button" className="btn small" onClick={toggleRoute}>
      {showRoute ? "Hide fastest route" : "Show fastest route"}
    </button>
  );
}

function RouteOptions({ game, p }: { game: GameState; p: Player }) {
  const dispatch = useGame((s) => s.dispatch);
  const autoRoute = useGame((s) => s.autoRoute);
  const setAutoRoute = useGame((s) => s.setAutoRoute);
  const steps = legalSteps(game);
  const forced = forcedStep(game);
  return (
    <>
      <div className="prompt">
        <b>{game.turn.movesLeft}</b>{" "}
        {game.turn.movesLeft === 1 ? "move" : "moves"} left
        {game.turn.bonusDue && !game.turn.bonusTaken && (
          <span className="badge">
            {game.turn.red === null ? "Bonus due" : `+${game.turn.red} bonus`}
          </span>
        )}
      </div>
      {forced === null && !autoRoute ? (
        <>
          <div className="hint">
            Pick a line (or tap a marker on the board):
          </div>
          <div className="options">
            {steps.map((eid) => {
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
          <button
            type="button"
            className="btn small"
            onClick={() => setAutoRoute(true)}
          >
            Auto-route the rest
          </button>
        </>
      ) : (
        <div className="hint">
          {autoRoute ? "Following the highlighted route…" : "Moving…"}
        </div>
      )}
    </>
  );
}

type Pick =
  { kind: "train"; train: TrainKind } | { kind: "railroad"; id: string };

const TRAIN_INFO: Record<
  "express" | "superchief",
  { name: string; text: string }
> = {
  express: {
    name: "Express",
    text: "Bonus roll of the red die on any doubles, not just boxcars (6-6).",
  },
  superchief: {
    name: "Super Chief",
    text: "Bonus roll of the red die every turn.",
  },
};

function PurchaseOptions({ game, p }: { game: GameState; p: Player }) {
  const dispatch = useGame((s) => s.dispatch);
  const select = useGame((s) => s.selectRailroad);
  const [pick, setPick] = useState<Pick | null>(null);
  const roads = bankRailroads(game)
    .map(getRailroad)
    .sort((a, b) => a.price - b.price);

  const choose = (next: Pick) => {
    const same =
      pick?.kind === next.kind &&
      (next.kind === "train"
        ? pick.kind === "train" && pick.train === next.train
        : pick.kind === "railroad" && pick.id === next.id);
    setPick(same ? null : next);
    select(!same && next.kind === "railroad" ? next.id : null, { frame: true });
  };
  const buy = (action: Action) => {
    select(null);
    dispatch(action);
  };

  const detail = (
    price: number,
    affordable: boolean,
    body: React.ReactNode,
    action: Action,
  ) => (
    <div className="buy-detail">
      {body}
      <div className="buy-cash">
        {affordable
          ? `Cash after: ${money(p.cash - price)}`
          : `You need ${money(Math.max(0, price - p.cash))} more.`}
      </div>
      <button
        type="button"
        className="btn primary"
        disabled={!affordable}
        onClick={() => buy(action)}
      >
        Confirm for {money(price)}
      </button>
    </div>
  );

  const trains = (["express", "superchief"] as const).filter((t) =>
    t === "express" ? p.train === "freight" : p.train !== "superchief",
  );

  return (
    <>
      <div className="prompt">Buy one item, or skip.</div>
      <div className="options">
        {trains.map((t) => {
          const price = t === "express" ? EXPRESS_PRICE : SUPERCHIEF_PRICE;
          const on = pick?.kind === "train" && pick.train === t;
          return (
            <Fragment key={t}>
              <button
                type="button"
                className={`option${on ? " selected" : ""}`}
                onClick={() => choose({ kind: "train", train: t })}
              >
                <span className="opt-main">{TRAIN_INFO[t].name}</span>
                <span className="opt-fee">{money(price)}</span>
              </button>
              {on &&
                detail(
                  price,
                  canBuyTrain(p, t),
                  <p>
                    {TRAIN_INFO[t].text} Replaces your{" "}
                    {p.train === "freight" ? "Freight" : "Express"}.
                  </p>,
                  { type: "buyTrain", player: p.id, train: t },
                )}
            </Fragment>
          );
        })}
        {roads.map((r) => {
          const on = pick?.kind === "railroad" && pick.id === r.id;
          return (
            <Fragment key={r.id}>
              <button
                type="button"
                className={`option${on ? " selected" : ""}`}
                onClick={() => choose({ kind: "railroad", id: r.id })}
                title={r.name}
              >
                <RoadSwatch road={r} />
                <span className="opt-main">
                  {r.code} <small>{r.name}</small>
                </span>
                <span className="opt-fee">{money(r.price)}</span>
              </button>
              {on &&
                detail(
                  r.price,
                  canBuyRailroad(game, p, r.id),
                  <p>
                    {r.cities.length} cities, {r.dots} spaces of track. Shown on
                    the board.
                  </p>,
                  { type: "buyRailroad", player: p.id, railroad: r.id },
                )}
            </Fragment>
          );
        })}
      </div>
      <button
        type="button"
        className="btn"
        onClick={() => buy({ type: "skipPurchase", player: p.id })}
      >
        Skip
      </button>
    </>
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

function HumanControls({ game, p }: { game: GameState; p: Player }) {
  const dispatch = useGame((s) => s.dispatch);
  const ph = game.phase;
  const id = p.id;
  switch (ph.kind) {
    case "homeRegion":
      return (
        <>
          <div className="prompt">Roll for your home region.</div>
          <button
            type="button"
            className="btn primary"
            onClick={() => dispatch({ type: "rollHomeRegion", player: id })}
          >
            Roll dice
          </button>
        </>
      );
    case "homeCity":
      return (
        <>
          <div className="prompt">
            Home region: <b>{REGIONS[ph.region].name}</b>. Roll for your home
            city.
          </div>
          <button
            type="button"
            className="btn primary"
            onClick={() => dispatch({ type: "rollHomeCity", player: id })}
          >
            Roll dice
          </button>
        </>
      );
    case "startTrip":
      return (
        <>
          {game.lastRoll?.kind === "homeCity" &&
            game.lastRoll.player === id && (
              <div className="prompt">
                You rolled <b>{cityName(p.home)}</b> as your home city!
              </div>
            )}
          <div className="prompt">
            {p.declared
              ? "Declared! Roll your alternate destination, then head home."
              : game.turn.bonusAfterArrival
                ? "Bonus due! Roll your next destination."
                : "Roll for your next destination."}
          </div>
          {canDeclare(game, id) && (
            <button
              type="button"
              className="btn gold"
              onClick={() => dispatch({ type: "declare", player: id })}
            >
              {atHome(p) ? "Declare & win!" : `Declare for ${cityName(p.home)}`}
            </button>
          )}
          <button
            type="button"
            className="btn primary"
            onClick={() => dispatch({ type: "rollRegion", player: id })}
          >
            Roll for region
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
          <div className="options grid">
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
    case "destCity":
      return (
        <>
          <div className="prompt">
            Region: <b>{REGIONS[ph.region].name}</b>. Roll for the city.
          </div>
          <button
            type="button"
            className="btn primary"
            onClick={() => dispatch({ type: "rollCity", player: id })}
          >
            Roll for city
          </button>
        </>
      );
    case "move":
      return (
        <>
          <TripInfo p={p} declareAmount={game.options.declareAmount} />
          <button
            type="button"
            className="btn primary"
            onClick={() => dispatch({ type: "rollMove", player: id })}
          >
            Roll to move
          </button>
          <RouteToggle />
        </>
      );
    case "moving":
      return (
        <>
          <TripInfo p={p} declareAmount={game.options.declareAmount} />
          <RouteOptions game={game} p={p} />
          <RouteToggle />
        </>
      );
    case "bonus":
      return (
        <>
          <TripInfo p={p} declareAmount={game.options.declareAmount} />
          <div className="prompt">Bonus roll! Roll the red die.</div>
          <button
            type="button"
            className="btn primary red"
            onClick={() => dispatch({ type: "rollBonus", player: id })}
          >
            Roll bonus
          </button>
          <RouteToggle />
        </>
      );
    case "purchase":
      return <PurchaseOptions game={game} p={p} />;
    case "debt": {
      const owed = ph.owed.reduce((a, d) => a + d.amount, 0);
      return (
        <>
          <div className="prompt">
            You owe {money(owed)} but have {money(p.cash)}. Auction a railroad:
          </div>
          <div className="options">
            {ownedRailroads(game, id).map((rid) => {
              const r = getRailroad(rid);
              return (
                <button
                  key={rid}
                  type="button"
                  className="option"
                  onClick={() =>
                    dispatch({
                      type: "sellRailroad",
                      player: id,
                      railroad: rid,
                    })
                  }
                >
                  <RoadSwatch road={r} />
                  <span className="opt-main">{r.code}</span>
                  <span className="opt-fee">
                    min {money(auctionMinBid(r.price))}
                  </span>
                </button>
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
    case "gameOver":
      return null;
  }
}

function botStatus(game: GameState, who: Player): string {
  const ph = game.phase;
  switch (ph.kind) {
    case "homeRegion":
    case "homeCity":
      return `${who.name} is rolling for a home city…`;
    case "startTrip":
    case "chooseRegion":
    case "destCity":
      return `${who.name} is rolling for a destination…`;
    case "move":
    case "moving":
    case "bonus":
      return `${who.name} is moving…`;
    case "purchase":
      return `${who.name} is shopping…`;
    case "debt":
      return `${who.name} is raising cash…`;
    case "auction":
      return `${who.name} is bidding…`;
    case "gameOver":
      return "";
  }
}

export function ActionPanel() {
  const game = useGame((s) => s.game);
  if (!game) return null;
  const who = actor(game);
  const me = game.players.find((p) => !p.isBot);
  const turnPlayer = currentPlayer(game);
  const acting = who ? getPlayer(game, who) : null;
  const owedNow = feesOwed(game).reduce((a, d) => a + d.amount, 0);
  const lastRoller = game.lastRoll
    ? getPlayer(game, game.lastRoll.player)
    : null;

  return (
    <aside className="panel">
      <div
        className="panel-head"
        style={{ borderColor: PLAYER_HEX[turnPlayer.color] }}
      >
        <span
          className="dot"
          style={{ background: PLAYER_HEX[turnPlayer.color] }}
        />
        <span className="panel-title">
          {turnPlayer.isBot ? `${turnPlayer.name}'s turn` : "Your turn"}
        </span>
        {owedNow > 0 && (
          <span className="fees-due" title="User fees, paid on arrival">
            fees {money(owedNow)} due
          </span>
        )}
      </div>
      {game.lastRoll && (
        <div className="roll-row">
          <Dice roll={game.lastRoll} />
          {lastRoller && <span className="roll-who">{lastRoller.name}</span>}
        </div>
      )}
      <div className="panel-body">
        {acting && !acting.isBot ? (
          <HumanControls game={game} p={acting} />
        ) : acting ? (
          <>
            {acting.id === turnPlayer.id && (
              <TripInfo p={acting} declareAmount={game.options.declareAmount} />
            )}
            <div className="hint">{botStatus(game, acting)}</div>
          </>
        ) : null}
        {me && acting?.isBot && me.destination && (
          <div className="mini-trip">
            Your trip: {cityName(me.origin)} → {cityName(targetCity(me))}
          </div>
        )}
      </div>
    </aside>
  );
}
