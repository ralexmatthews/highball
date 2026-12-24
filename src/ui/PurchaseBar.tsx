import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getRailroad, type Railroad } from "../data/board.ts";
import {
  bankRailroads,
  canBuyRailroad,
  canBuyTrain,
  connectsToOwned,
  EXPRESS_PRICE,
  getPlayer,
  newCities,
  SUPERCHIEF_PRICE,
  type Action,
  type GameState,
  type Player,
} from "../engine/index.ts";
import { isShopping, useGame } from "../store/gameStore.ts";
import { money } from "./format.ts";
import { useBusy } from "./hooks.ts";
import { RoadSwatch } from "./RoadSwatch.tsx";

type Item =
  | { key: string; kind: "railroad"; road: Railroad; price: number }
  | {
      key: string;
      kind: "train";
      train: "express" | "superchief";
      name: string;
      blurb: string;
      price: number;
    };

function itemsFor(game: GameState, p: Player): Item[] {
  const roads: Item[] = bankRailroads(game)
    .map(getRailroad)
    .sort((a, b) => a.price - b.price || a.code.localeCompare(b.code))
    .map((road) => ({
      key: road.id,
      kind: "railroad",
      road,
      price: road.price,
    }));
  const trains: Item[] = [];
  if (p.train === "freight")
    trains.push({
      key: "train:express",
      kind: "train",
      train: "express",
      name: "Express",
      blurb: "Bonus roll on any doubles",
      price: EXPRESS_PRICE,
    });
  if (p.train !== "superchief")
    trains.push({
      key: "train:superchief",
      kind: "train",
      train: "superchief",
      name: "Super Chief",
      blurb: "Bonus roll every turn",
      price: SUPERCHIEF_PRICE,
    });
  return [...roads, ...trains];
}

function newCitiesText(count: number): string {
  if (count === 0) return "No new cities";
  return `+${count} new ${count === 1 ? "city" : "cities"}`;
}

// Purchase mode: every railroad and train for sale in a bar across the bottom. The card in the
// middle is the one picked, and its railroad lights up on the board.
export function PurchaseBar() {
  const shopping = useGame(isShopping);
  const game = useGame((s) => s.game);
  const me = useGame((s) => s.localPlayerId);
  if (!shopping || !game || !me) return null;
  return <ShopBar key={game.turnNumber} game={game} p={getPlayer(game, me)} />;
}

function ShopBar({ game, p }: { game: GameState; p: Player }) {
  const dispatch = useGame((s) => s.dispatch);
  const select = useGame((s) => s.selectRailroad);
  const selected = useGame((s) => s.selectedRailroad);
  const busy = useBusy();
  const items = itemsFor(game, p);
  const [trainPick, setTrainPick] = useState<string | null>(null);
  const current =
    selected && items.some((i) => i.key === selected) ? selected : trainPick;
  const scroller = useRef<HTMLDivElement>(null);
  // When the player last touched, dragged or wheeled the bar. Only their scrolling picks cards;
  // the bar gliding to a card picked some other way never does.
  const touched = useRef(0);
  const touch = () => {
    touched.current = performance.now();
  };
  // The last card picked by scrolling, which the bar shouldn't then re-center.
  const scrollPicked = useRef<string | null>(null);

  const pick = (item: Item) => {
    if (item.kind === "railroad") {
      setTrainPick(null);
      select(item.road.id);
    } else {
      setTrainPick(item.key);
      select(null);
    }
  };

  // Start on the cheapest railroad; let go of the board selection when shopping ends.
  const start = useRef({ first: items[0], pick, select });
  useLayoutEffect(() => {
    const { first, pick: choose, select: unselect } = start.current;
    if (first) choose(first);
    return () => unselect(null);
  }, []);

  // A railroad tapped on the board slides its card to the middle.
  useEffect(() => {
    // The player's own scroll already has this card under their finger.
    if (current === scrollPicked.current) return;
    scrollPicked.current = null;
    const card = scroller.current?.querySelector<HTMLElement>(
      `[data-key="${current}"]`,
    );
    if (!card) return;
    touched.current = 0;
    card.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: "smooth",
    });
  }, [current]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best: HTMLElement | null = null;
    let bestGap = Infinity;
    for (const card of el.querySelectorAll<HTMLElement>("[data-key]")) {
      const gap = Math.abs(card.offsetLeft + card.offsetWidth / 2 - mid);
      if (gap < bestGap) {
        bestGap = gap;
        best = card;
      }
    }
    const key = best?.dataset.key;
    // A flick keeps coasting for a while after the finger lifts.
    if (performance.now() - touched.current > 2500) return;
    const item = items.find((i) => i.key === key);
    if (item && item.key !== current) {
      scrollPicked.current = item.key;
      pick(item);
    }
  };

  const step = (by: number) => {
    const i = items.findIndex((it) => it.key === current);
    const next = items[Math.min(items.length - 1, Math.max(0, i + by))];
    touched.current = 0;
    if (next) pick(next);
  };

  // Arrow keys step through the cards; the handler reads the latest step through a ref.
  const stepRef = useRef(step);
  useLayoutEffect(() => {
    stepRef.current = step;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") stepRef.current(1);
      else if (e.key === "ArrowLeft") stepRef.current(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const chosen = items.find((i) => i.key === current) ?? null;
  const affordable = (item: Item) =>
    item.kind === "railroad"
      ? canBuyRailroad(game, p, item.road.id)
      : canBuyTrain(p, item.train);
  const buy = (item: Item) => {
    const action: Action =
      item.kind === "railroad"
        ? { type: "buyRailroad", player: p.id, railroad: item.road.id }
        : { type: "buyTrain", player: p.id, train: item.train };
    select(null);
    dispatch(action);
  };

  return (
    <div className="shop-bar" data-pointer-avoid>
      <div
        className="shop-scroll"
        ref={scroller}
        onScroll={onScroll}
        onPointerDown={touch}
        onTouchMove={touch}
        onWheel={touch}
      >
        {items.map((item) => {
          const can = affordable(item);
          const link =
            item.kind === "railroad" &&
            connectsToOwned(game, p.id, item.road.id);
          return (
            <button
              key={item.key}
              type="button"
              data-key={item.key}
              className={`shop-card${item.key === current ? " on" : ""}${can ? "" : " poor"}`}
              aria-pressed={item.key === current}
              onClick={() => {
                touched.current = 0;
                pick(item);
              }}
            >
              {item.kind === "railroad" ? (
                <>
                  <span className="shop-code">
                    <RoadSwatch road={item.road} />
                    {item.road.code}
                  </span>
                  <span className="shop-name">
                    {newCitiesText(newCities(game, p.id, item.road.id).length)}
                  </span>
                </>
              ) : (
                <>
                  <span className="shop-code">{item.name}</span>
                  <span className="shop-name">{item.blurb}</span>
                </>
              )}
              <span className="shop-price">
                {can
                  ? money(item.price)
                  : `${money(item.price - p.cash)} short`}
              </span>
              {link && (
                <span
                  className="shop-link"
                  title="Connects to your railroads"
                  aria-label="Connects to your railroads"
                >
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="shop-actions">
        <button
          type="button"
          className="btn primary"
          disabled={busy || !chosen || !affordable(chosen)}
          onClick={() => chosen && buy(chosen)}
        >
          {chosen
            ? `Buy ${chosen.kind === "railroad" ? chosen.road.code : chosen.name}`
            : "Buy"}
        </button>
        <span className="shop-cash">
          {chosen && affordable(chosen)
            ? `Leaves ${money(p.cash - chosen.price)}`
            : `You have ${money(p.cash)}`}
        </span>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            select(null);
            dispatch({ type: "skipPurchase", player: p.id });
          }}
        >
          Skip
        </button>
      </div>
    </div>
  );
}
