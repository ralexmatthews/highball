import { useEffect, useState } from "react";
import { BOARD, getRailroad } from "../data/board.ts";
import { getCity } from "../data/cities.ts";
import {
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
import { isShopping, useGame } from "../store/gameStore.ts";
import { ActionPanel, TurnStatus } from "./ActionPanel.tsx";
import { money, railroadCount, shortMoney } from "./format.ts";
import { TokenIcon } from "./TokenIcon.tsx";
import { RoadSwatch } from "./RoadSwatch.tsx";
import {
  DeviceMapStyleControl,
  MapStyleRow,
  RoomMapStyleControl,
} from "./MapStyleField.tsx";
import { ViewAngleRow } from "./ViewAngleField.tsx";
import { BotSpeedRow, SettingRow, SettingsGroup } from "./Settings.tsx";
import { CloseIcon, MenuIcon, TargetIcon } from "./icons.tsx";
import { StepArrows } from "./StepArrows.tsx";
import { DestPointer } from "./DestPointer.tsx";
import { BoardDisplayFields } from "./BoardDisplayFields.tsx";
import { RoomSheet } from "./RoomSheet.tsx";
import { FullscreenField } from "./ScreenTip.tsx";
import { StandInBanner } from "./StandIn.tsx";
import { useNet } from "../store/netStore.ts";
import { NavButton } from "./NavButton.tsx";
import { RollStage } from "./RollStage.tsx";
import { TripChip } from "./TripChip.tsx";
import { PurchaseBar } from "./PurchaseBar.tsx";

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
    <div
      className="road-card"
      role="dialog"
      aria-label={r.name}
      data-pointer-avoid
    >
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

const SHEET_LINKS = [
  { id: "railroads", title: "Railroads", desc: "Owners, prices and fees" },
  { id: "players", title: "Players", desc: "Cash, trips and holdings" },
  { id: "log", title: "Game log", desc: "Every roll, payout and sale" },
] as const;

function SheetLinks() {
  const setSheet = useGame((s) => s.setSheet);
  return (
    <nav className="sheet-links">
      {SHEET_LINKS.map((l) => (
        <button
          key={l.id}
          type="button"
          className="sheet-link"
          onClick={() => setSheet(l.id)}
        >
          <span className="sheet-link-title">{l.title}</span>
          <span className="sheet-link-desc">{l.desc}</span>
        </button>
      ))}
    </nav>
  );
}

function MenuSheet() {
  const quit = useGame((s) => s.quitToMenu);
  const online = useNet((s) => s.route.kind !== "local");
  const role = useNet((s) => s.role);
  const room = useNet((s) => s.room);
  const host = role === "host";
  return (
    <Sheet title="Menu">
      <div className="menu-sheet">
        <SheetLinks />
        {!online && (
          <SettingsGroup title="Gameplay">
            <BotSpeedRow />
          </SettingsGroup>
        )}
        <SettingsGroup title="Display">
          {!online ? (
            <MapStyleRow />
          ) : host ? (
            room && (
              <SettingRow
                title="Map"
                desc="Sets the map on the TV and on every phone that matches it."
              >
                <RoomMapStyleControl value={room.config.mapStyle} />
              </SettingRow>
            )
          ) : (
            <SettingRow
              title="Map"
              desc="Follow the TV, or pick a different map just for this phone."
            >
              <DeviceMapStyleControl />
            </SettingRow>
          )}
          <ViewAngleRow />
          <FullscreenField />
        </SettingsGroup>
        <SettingsGroup title="Railroad markings">
          <BoardDisplayFields />
        </SettingsGroup>
        {online ? (
          <SettingsGroup title="This game">
            <RoomSheet />
          </SettingsGroup>
        ) : (
          <div className="menu-sheet-foot">
            <p className="hint">
              Your game saves automatically. Pick it back up from the main menu.
            </p>
            <button type="button" className="btn" onClick={quit}>
              Main menu
            </button>
          </div>
        )}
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
    <div className="toasts" aria-live="polite" data-pointer-avoid>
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
  const shopping = useGame(isShopping);
  const online = useNet((s) => s.route.kind !== "local");
  if (!game) return null;
  // While shopping, a railroad for sale is shown by its card in the purchase bar instead.
  const roadCard =
    selectedRailroad && !(shopping && game.owners[selectedRailroad] === null);
  return (
    <div className={`hud${shopping ? " shopping" : ""}`}>
      <DestPointer game={game} tv={false} />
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
      <div className="corner">
        <TripChip game={game} />
        <ActionPanel />
      </div>
      <NavButton />
      <RollStage />
      {online && <StandInBanner />}
      <PurchaseBar />
      {roadCard && <RailroadCard game={game} id={selectedRailroad} />}
      <div className="notices">
        <TurnStatus />
        <Toasts />
      </div>
      <ErrorToast />
      {sheet === "railroads" && <RailroadsSheet game={game} />}
      {sheet === "players" && <PlayersSheet game={game} />}
      {sheet === "log" && <LogSheet game={game} />}
      {sheet === "menu" && <MenuSheet />}
      {game.phase.kind === "gameOver" && <GameOver game={game} />}
    </div>
  );
}
