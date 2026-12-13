import { useEffect, useState } from "react";
import { BOARD, getRailroad } from "../data/board.ts";
import { getCity } from "../data/cities.ts";
import {
  actor,
  bankRailroads,
  canBuyRailroad,
  cashThreshold,
  cashVisible,
  fullRate,
  ownedRailroads,
  targetCity,
  type GameState,
  type LogEntry,
  type Player,
  type PlayerId,
} from "../engine/index.ts";
import { PLAYER_HEX } from "../render/colors.ts";
import { useGame } from "../store/gameStore.ts";
import { ActionPanel } from "./ActionPanel.tsx";
import { money, railroadCount, shortMoney } from "./format.ts";
import { TokenIcon } from "./TokenIcon.tsx";
import { RoadSwatch } from "./RoadSwatch.tsx";
import {
  DeviceMapStyleField,
  MapStyleField,
  RoomMapStyleField,
} from "./MapStyleField.tsx";
import { ViewAngleField } from "./ViewAngleField.tsx";
import { CloseIcon, MenuIcon, TargetIcon } from "./icons.tsx";
import { StepArrows } from "./StepArrows.tsx";
import { BoardDisplayFields } from "./BoardDisplayFields.tsx";
import { RoomSheet } from "./RoomSheet.tsx";
import { StandInBanner } from "./StandIn.tsx";
import { useNet } from "../store/netStore.ts";

// Other players' cash stays secret until it crosses the announce threshold.
function cashText(
  game: GameState,
  viewer: PlayerId | null,
  p: Player,
  fmt: (n: number) => string,
): string {
  return cashVisible(game, viewer, p)
    ? fmt(p.cash)
    : `< ${fmt(cashThreshold(game))}`;
}

export function PlayerStrip({
  game,
  className = "",
}: {
  game: GameState;
  className?: string;
}) {
  const setSheet = useGame((s) => s.setSheet);
  const viewer = useGame((s) => s.localPlayerId);
  return (
    <div className={`strip ${className}`}>
      {game.players.map((p, i) => (
        <button
          key={p.id}
          type="button"
          className={`chip ${i === game.current ? "active" : ""} ${p.out ? "out" : ""}`}
          style={{
            borderColor: i === game.current ? PLAYER_HEX[p.color] : undefined,
          }}
          onClick={() => setSheet("players")}
        >
          <TokenIcon color={PLAYER_HEX[p.color]} train={p.train} />
          <span className="chip-text">
            <span className="chip-name">
              {p.name}
              {p.declared && <span className="badge tiny">HOME</span>}
            </span>
            <span className="chip-cash">
              {p.out ? "out" : cashText(game, viewer, p, shortMoney)} ·{" "}
              {railroadCount(ownedRailroads(game, p.id).length)}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

// Whose turn it is, your cash, and a dot per opponent. Opens the Players sheet.
function TurnPill({ game }: { game: GameState }) {
  const setSheet = useGame((s) => s.setSheet);
  const viewer = useGame((s) => s.localPlayerId);
  const turn = game.players[game.current];
  const me = game.players.find((p) => p.id === viewer);
  if (!turn) return null;
  return (
    <button
      type="button"
      className="turn-pill"
      onClick={() => setSheet("players")}
      aria-label="Players"
    >
      <span
        className="turn-dot"
        style={{ background: PLAYER_HEX[turn.color] }}
      />
      <b>{turn.id === viewer ? "Your turn" : `${turn.name}’s turn`}</b>
      {me && !me.out && (
        <span className="turn-cash">{shortMoney(me.cash)}</span>
      )}
      <span className="turn-others">
        {game.players
          .filter((p) => p.id !== viewer)
          .map((p) => (
            <span
              key={p.id}
              className={`turn-other${p.id === turn.id ? " active" : ""}${p.out ? " out" : ""}`}
              style={{ background: PLAYER_HEX[p.color] }}
            />
          ))}
      </span>
    </button>
  );
}

function Sheet({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const setSheet = useGame((s) => s.setSheet);
  return (
    <div className="sheet-backdrop" onClick={() => setSheet(null)}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setSheet(null)}
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

function RailroadCard({ game, id }: { game: GameState; id: string }) {
  const select = useGame((s) => s.selectRailroad);
  const localPlayerId = useGame((s) => s.localPlayerId);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && select(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select]);
  const r = BOARD.railroadById[id];
  if (!r) return null;
  const owner = game.players.find((p) => p.id === game.owners[id]);
  const fee = localPlayerId ? fullRate(game, localPlayerId, id) : null;
  const payee = fee?.payee
    ? game.players.find((p) => p.id === fee.payee)
    : null;
  return (
    <div className="road-card" role="dialog" aria-label={r.name}>
      <div className="road-card-head" style={{ borderColor: r.color }}>
        <RoadSwatch road={r} />
        <span className="road-card-title">
          <b>{r.name}</b>
          <span className="road-card-code">{r.code}</span>
        </span>
        <button
          type="button"
          className="icon-btn"
          onClick={() => select(null)}
          aria-label="Close"
        >
          <CloseIcon />
        </button>
      </div>
      <dl className="road-card-facts">
        <dt>Owner</dt>
        <dd>
          {owner ? (
            <span style={{ color: PLAYER_HEX[owner.color], fontWeight: 700 }}>
              {owner.id === localPlayerId ? "You" : owner.name}
            </span>
          ) : (
            "Bank (for sale)"
          )}
        </dd>
        <dt>Price</dt>
        <dd>{money(r.price)}</dd>
        {fee && (
          <>
            <dt>Your fee</dt>
            <dd>
              {fee.payee === null
                ? "Free (yours)"
                : `${money(fee.rate)} per trip to ${payee ? payee.name : "the bank"}`}
            </dd>
          </>
        )}
        <dt>Length</dt>
        <dd>{r.dots} spaces</dd>
      </dl>
      <div className="road-card-cities">
        {r.cities.map((c) => getCity(c).name).join(" · ")}
      </div>
      <BuyFromCard game={game} id={id} />
    </div>
  );
}

// Lets the shopper buy the railroad they tapped on the board without hunting for it in the list.
function BuyFromCard({ game, id }: { game: GameState; id: string }) {
  const localPlayerId = useGame((s) => s.localPlayerId);
  const dispatch = useGame((s) => s.dispatch);
  const select = useGame((s) => s.selectRailroad);
  const pending = useNet((s) => s.pendingActionId !== null);
  const me = game.players.find((p) => p.id === localPlayerId);
  if (
    !me ||
    game.phase.kind !== "purchase" ||
    actor(game) !== me.id ||
    !bankRailroads(game).includes(id)
  )
    return null;
  const price = getRailroad(id).price;
  const affordable = canBuyRailroad(game, me, id);
  return (
    <div className="road-card-buy">
      <span className="road-card-cash">
        {affordable
          ? `Cash after: ${money(me.cash - price)}`
          : `You need ${money(price - me.cash)} more.`}
      </span>
      <button
        type="button"
        className="btn primary"
        disabled={!affordable || pending}
        onClick={() => {
          select(null);
          dispatch({ type: "buyRailroad", player: me.id, railroad: id });
        }}
      >
        Buy for {money(price)}
      </button>
    </div>
  );
}

function RailroadsSheet({ game }: { game: GameState }) {
  const select = useGame((s) => s.selectRailroad);
  const setSheet = useGame((s) => s.setSheet);
  const roads = [...BOARD.railroads].sort((a, b) => b.price - a.price);
  return (
    <Sheet title="Railroads">
      <table className="table">
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Price</th>
            <th>Owner</th>
          </tr>
        </thead>
        <tbody>
          {roads.map((r) => {
            const owner = game.players.find((p) => p.id === game.owners[r.id]);
            return (
              <tr
                key={r.id}
                className="clickable"
                onClick={() => {
                  select(r.id, { frame: true });
                  setSheet(null);
                }}
              >
                <td>
                  <RoadSwatch road={r} /> {r.code}
                </td>
                <td>{r.name}</td>
                <td>{money(r.price)}</td>
                <td>
                  {owner ? (
                    <span
                      style={{
                        color: PLAYER_HEX[owner.color],
                        fontWeight: 700,
                      }}
                    >
                      {owner.name}
                    </span>
                  ) : (
                    "Bank"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Sheet>
  );
}

function PlayersSheet({ game }: { game: GameState }) {
  const viewer = useGame((s) => s.localPlayerId);
  return (
    <Sheet title="Players">
      <div className="players">
        {game.players.map((p) => {
          const dest = targetCity(p);
          return (
            <div
              key={p.id}
              className="player-card"
              style={{ borderColor: PLAYER_HEX[p.color] }}
            >
              <div className="pc-head">
                <TokenIcon color={PLAYER_HEX[p.color]} train={p.train} />
                <b>{p.name}</b>
                <span>{p.out ? "Out" : cashText(game, viewer, p, money)}</span>
              </div>
              <div className="pc-line">
                Home: {p.home ? getCity(p.home).name : "—"} · Train:{" "}
                {p.train === "superchief"
                  ? "Super Chief"
                  : p.train === "express"
                    ? "Express"
                    : "Freight"}
              </div>
              <div className="pc-line">
                {p.declared
                  ? "Declared for home"
                  : `Going to: ${dest ? getCity(dest).name : "—"}`}
              </div>
              <div className="pc-roads">
                {ownedRailroads(game, p.id).map((rid) => {
                  const r = getRailroad(rid);
                  return (
                    <span key={rid} className="pill" title={r.name}>
                      <RoadSwatch road={r} native />
                      {r.code}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

function LogSheet({ game }: { game: GameState }) {
  const entries = [...game.log].reverse();
  return (
    <Sheet title="Game log">
      <ol className="log">
        {entries.map((e) => {
          const p = game.players.find((x) => x.id === e.player);
          return (
            <li key={e.seq} className={`log-${e.kind}`}>
              {p && (
                <span
                  className="dot"
                  style={{ background: PLAYER_HEX[p.color] }}
                />
              )}
              {e.text}
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

function SheetLinks() {
  const setSheet = useGame((s) => s.setSheet);
  return (
    <div className="sheet-links">
      <button
        type="button"
        className="btn"
        onClick={() => setSheet("railroads")}
      >
        Railroads
      </button>
      <button type="button" className="btn" onClick={() => setSheet("players")}>
        Players
      </button>
      <button type="button" className="btn" onClick={() => setSheet("log")}>
        Game log
      </button>
    </div>
  );
}

function MenuSheet() {
  const quit = useGame((s) => s.quitToMenu);
  const prefs = useGame((s) => s.prefs);
  const setPrefs = useGame((s) => s.setPrefs);
  const online = useNet((s) => s.route.kind !== "local");
  const role = useNet((s) => s.role);
  const room = useNet((s) => s.room);
  if (online)
    return (
      <Sheet title="Menu">
        <div className="menu-sheet">
          <SheetLinks />
          {role === "host" ? (
            room && <RoomMapStyleField value={room.config.mapStyle} />
          ) : (
            <DeviceMapStyleField />
          )}
          <ViewAngleField />
          <BoardDisplayFields />
          <RoomSheet />
        </div>
      </Sheet>
    );
  return (
    <Sheet title="Menu">
      <div className="menu-sheet">
        <SheetLinks />
        <div className="field">
          <span>Bot speed</span>
          <div className="seg">
            {(["normal", "fast"] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                className={prefs.speed === sp ? "on" : ""}
                onClick={() => setPrefs({ speed: sp })}
              >
                {sp === "normal" ? "Normal" : "Fast"}
              </button>
            ))}
          </div>
        </div>
        <MapStyleField />
        <ViewAngleField />
        <BoardDisplayFields />
        <p className="hint">
          Your game saves automatically. You can continue it from the main menu.
        </p>
        <button type="button" className="btn" onClick={quit}>
          Main menu
        </button>
      </div>
    </Sheet>
  );
}

const TOAST_KINDS = new Set([
  "payout",
  "fee",
  "buy",
  "sell",
  "declare",
  "rover",
  "win",
  "out",
]);
// What other players do that matters to you. The log keeps the rest.
const OTHERS_KINDS = new Set(["buy", "sell", "declare", "rover", "win", "out"]);
const TOAST_MS = 5000;
const MAX_TOASTS = 2;

interface Note {
  key: number;
  kind: string;
  text: string;
  color: string | null;
  until: number;
}

function noteOf(game: GameState, entries: LogEntry[]): Note | null {
  const first = entries[0];
  if (!first) return null;
  const p = game.players.find((x) => x.id === first.player);
  const alarm = entries.find((e) => e.kind === "rover" || e.kind === "out");
  return {
    key: first.seq,
    kind: (alarm ?? first).kind,
    text: entries.map((e) => e.text).join(" · "),
    color: p ? PLAYER_HEX[p.color] : null,
    until: performance.now() + TOAST_MS,
  };
}

// Your own events show at once; each other player's turn is summed up in one note when it ends.
// `everyone` (the TV) shows every kind for every player.
export function Toasts({ everyone = false }: { everyone?: boolean }) {
  const [shown, setShown] = useState<Note[]>([]);

  // Log entries arrive with each new game state from the store.
  useEffect(() => {
    let held: LogEntry[] = [];
    return useGame.subscribe((st, prev) => {
      const game = st.game;
      const before = prev.game;
      if (!game || !before || game === before) return;
      const fresh = game.log.filter(
        (e) => e.seq > before.logSeq && TOAST_KINDS.has(e.kind),
      );
      const notes: Note[] = [];
      for (const e of fresh) {
        const other = e.player !== null && e.player !== st.localPlayerId;
        if (!other) {
          const n = noteOf(game, [e]);
          if (n) notes.push(n);
        } else if (everyone || OTHERS_KINDS.has(e.kind)) held.push(e);
      }
      if (before.current !== game.current || game.phase.kind === "gameOver") {
        const byPlayer = new Map<string, LogEntry[]>();
        for (const e of held) {
          const k = e.player ?? "";
          byPlayer.set(k, [...(byPlayer.get(k) ?? []), e]);
        }
        held = [];
        for (const entries of byPlayer.values()) {
          const n = noteOf(game, entries);
          if (n) notes.push(n);
        }
      }
      if (notes.length > 0)
        setShown((s) => [...s, ...notes].slice(-MAX_TOASTS));
    });
  }, [everyone]);

  useEffect(() => {
    const next = shown[0];
    if (!next) return;
    const t = setTimeout(
      () => setShown((s) => s.filter((n) => n.until > performance.now())),
      Math.max(0, next.until - performance.now()),
    );
    return () => clearTimeout(t);
  }, [shown]);

  return (
    <div className="toasts" aria-live="polite">
      {shown.map((n) => (
        <div key={n.key} className={`toast toast-${n.kind}`}>
          {n.color && <span className="dot" style={{ background: n.color }} />}
          {n.text}
        </div>
      ))}
    </div>
  );
}

export function GameOver({ game }: { game: GameState }) {
  const quit = useGame((s) => s.quitToMenu);
  const online = useNet((s) => s.route.kind !== "local");
  const leaveRoom = useNet((s) => s.leaveRoom);
  const localPlayerId = useGame((s) => s.localPlayerId);
  const winner = game.players.find((p) => p.id === game.winner);
  const last = [...game.log].reverse().find((e) => e.kind === "win");
  return (
    <div className="sheet-backdrop">
      <div className="sheet gameover">
        <h2>
          {winner
            ? winner.id === localPlayerId
              ? "You win!"
              : `${winner.name} wins`
            : "Game over"}
        </h2>
        {winner && winner.id === localPlayerId ? (
          <p>You made it home with {money(winner.cash)}. Highball!</p>
        ) : (
          last && <p>{last.text}</p>
        )}
        <table className="table">
          <tbody>
            {[...game.players]
              .sort((a, b) => b.cash - a.cash)
              .map((p) => (
                <tr key={p.id}>
                  <td>
                    <span
                      className="dot"
                      style={{ background: PLAYER_HEX[p.color] }}
                    />{" "}
                    {p.name}
                  </td>
                  <td>{p.out ? "Out" : money(p.cash)}</td>
                  <td>{railroadCount(ownedRailroads(game, p.id).length)}</td>
                </tr>
              ))}
          </tbody>
        </table>
        {online ? (
          <button type="button" className="btn primary" onClick={leaveRoom}>
            Back to menu
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={quit}>
            New game
          </button>
        )}
      </div>
    </div>
  );
}

function ErrorToast() {
  const error = useGame((s) => s.error);
  const clear = useGame((s) => s.clearError);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(clear, 2500);
    return () => clearTimeout(t);
  }, [error, clear]);
  if (!error) return null;
  return <div className="error-toast">{error}</div>;
}

export function Hud() {
  const game = useGame((s) => s.game);
  const sheet = useGame((s) => s.sheet);
  const setSheet = useGame((s) => s.setSheet);
  const requestFocus = useGame((s) => s.requestFocus);
  const selectedRailroad = useGame((s) => s.selectedRailroad);
  const online = useNet((s) => s.route.kind !== "local");
  if (!game) return null;
  return (
    <div className="hud">
      <StepArrows />
      <TurnPill game={game} />
      <div className="tools">
        <button
          type="button"
          className="tool"
          onClick={() => setSheet("menu")}
          aria-label="Menu"
        >
          <MenuIcon />
        </button>
        <button
          type="button"
          className="tool"
          onClick={requestFocus}
          aria-label="Back to my train"
        >
          <TargetIcon />
        </button>
      </div>
      <ActionPanel />
      {online && <StandInBanner />}
      {selectedRailroad && <RailroadCard game={game} id={selectedRailroad} />}
      <Toasts />
      <ErrorToast />
      {sheet === "railroads" && <RailroadsSheet game={game} />}
      {sheet === "players" && <PlayersSheet game={game} />}
      {sheet === "log" && <LogSheet game={game} />}
      {sheet === "menu" && <MenuSheet />}
      {game.phase.kind === "gameOver" && <GameOver game={game} />}
    </div>
  );
}
