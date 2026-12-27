import { create } from "zustand";
import { BOARD } from "../data/board.ts";
import {
  actor,
  apply,
  createGame,
  ownedRailroads,
  PLAYER_COLORS,
  STATE_VERSION,
  upgradeSave,
  type Action,
  type GameState,
  type PlayerColor,
  type PlayerId,
  type PlayerSetup,
} from "../engine/index.ts";
import {
  auctionKey,
  nextAutoAction,
  type AutoRoute,
  reconcileSeatPrefs,
  soloSeat,
  TURN_PAUSE_MS,
  type BotSpeed,
} from "./automation.ts";
import type { MapStyle } from "../net/protocol.ts";
import { useNet } from "./netStore.ts";

const SAVE_KEY = "highball.save.v1";
const PREFS_KEY = "highball.prefs.v1";

const BOT_NAMES = [
  "Casey",
  "Ida",
  "Hank",
  "Mabel",
  "Otis",
  "Pearl",
  "Rufus",
  "Vera",
];

export type { MapStyle } from "../net/protocol.ts";

export type Sheet = null | "railroads" | "log" | "menu" | "players";

export interface NewGameOptions {
  name: string;
  color: PlayerColor;
  opponents: number;
  declareAmount: number;
  seed?: number;
}

interface Prefs {
  name: string;
  color: PlayerColor;
  opponents: number;
  declareAmount: number;
  speed: BotSpeed;
  mapStyle: MapStyle;
  // Degrees the camera leans away from straight down, 0 to MAX_VIEW_ANGLE.
  viewAngle: number;
  // Draw owned railroads as solid lines in their owner's color.
  showOwners: boolean;
  // Glow under every railroad the local player owns.
  highlightMine: boolean;
  // Host with this device as the TV, rather than playing on it.
  hostTv: boolean;
}

export const MAX_VIEW_ANGLE = 45;

export interface GameStore {
  // Online, the server owns the game: actions go over the network and nothing is saved locally.
  mode: "local" | "online";
  screen: "menu" | "game";
  game: GameState | null;
  // The player this device controls; null for a spectator (TV) view.
  localPlayerId: PlayerId | null;
  prefs: Prefs;
  autoRoute: AutoRoute;
  // Highlight the suggested route. Off by default and reset each turn.
  showRoute: boolean;
  // Auction the human dropped out of; their turns in it pass automatically.
  auctionDropout: string | null;
  selectedRailroad: string | null;
  // Bumped when the camera should frame the selected railroad.
  frameSeq: number;
  sheet: Sheet;
  error: string | null;
  focusSeq: number;
  // Camera framing the local player's train and destination, with both marked.
  overview: boolean;
  // The player has panned or zoomed since the camera last centered on their train.
  cameraFree: boolean;
  newGame: (opts: NewGameOptions) => void;
  continueGame: () => void;
  quitToMenu: () => void;
  dispatch: (action: Action) => void;
  setPrefs: (prefs: Partial<Prefs>) => void;
  setAutoRoute: (mode: AutoRoute) => void;
  toggleRoute: () => void;
  dropOutOfAuction: () => void;
  selectRailroad: (id: string | null, opts?: { frame?: boolean }) => void;
  setSheet: (sheet: Sheet) => void;
  clearError: () => void;
  requestFocus: () => void;
  toggleOverview: () => void;
  // Online: the room's game (null in the lobby) and this device's player.
  receiveGame: (game: GameState | null, localPlayerId: PlayerId | null) => void;
  // Online: this seat's server-side prefs.
  receivePrefs: (
    prefs: { autoRoute: AutoRoute; auctionDropout: string | null } | null,
  ) => void;
  // Back to local mode after leaving a room.
  leaveOnline: () => void;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function myRailroads(game: GameState, me: PlayerId | null): string[] {
  return me ? ownedRailroads(game, me) : [];
}

// In single-player the one human is the local player.
// The local player is choosing what to buy: the purchase bar is up and the board stays whole.
export function isShopping(
  s: Pick<GameStore, "game" | "localPlayerId">,
): boolean {
  return (
    s.game?.phase.kind === "purchase" &&
    s.localPlayerId !== null &&
    actor(s.game) === s.localPlayerId
  );
}

export function soloPlayerId(game: GameState): PlayerId | null {
  return game.players.find((p) => !p.isBot)?.id ?? null;
}

export function loadSave(): GameState | null {
  const raw = storage()?.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    const g = JSON.parse(raw) as GameState;
    return g.version === STATE_VERSION &&
      g.board === BOARD.signature &&
      g.phase.kind !== "gameOver"
      ? upgradeSave(g)
      : null;
  } catch {
    return null;
  }
}

function writeSave(game: GameState | null) {
  const s = storage();
  if (!s) return;
  try {
    if (game && game.phase.kind !== "gameOver")
      s.setItem(SAVE_KEY, JSON.stringify(game));
    else s.removeItem(SAVE_KEY);
  } catch {
    // Storage full or blocked: saving is best-effort.
  }
}

const DEFAULT_PREFS: Prefs = {
  name: "You",
  color: "red",
  opponents: 3,
  declareAmount: 200_000,
  speed: "normal",
  mapStyle: "classic",
  viewAngle: 29,
  showOwners: true,
  highlightMine: false,
  hostTv: true,
};

function loadPrefs(): Prefs {
  try {
    const raw = storage()?.getItem(PREFS_KEY);
    return raw
      ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) }
      : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function buildPlayers(opts: NewGameOptions): PlayerSetup[] {
  const others = PLAYER_COLORS.filter((c) => c !== opts.color);
  const bots: PlayerSetup[] = others
    .slice(0, opts.opponents)
    .map((color, i) => ({
      name: BOT_NAMES[i] ?? `Bot ${i + 1}`,
      color,
      isBot: true,
    }));
  return [
    { name: opts.name || "You", color: opts.color, isBot: false },
    ...bots,
  ];
}

let timer: ReturnType<typeof setTimeout> | null = null;
// The camera and the next automatic action wait out TURN_PAUSE_MS after the turn passes.
let pauseTimer: ReturnType<typeof setTimeout> | null = null;
let pauseUntil = 0;

export const useGame = create<GameStore>((set, get) => {
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = null;
    const { game, prefs, autoRoute, auctionDropout, screen, mode } = get();
    if (!game || screen !== "game" || mode !== "local") return;
    const next = nextAutoAction(game, {
      speed: prefs.speed,
      seat: soloSeat(autoRoute, auctionDropout),
    });
    if (!next) return;
    const pause = Math.max(0, pauseUntil - performance.now());
    timer = setTimeout(() => {
      timer = null;
      if (get().game === game) get().dispatch(next.action);
    }, next.delay + pause);
  }

  function stopTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (pauseTimer) clearTimeout(pauseTimer);
    pauseTimer = null;
    pauseUntil = 0;
  }

  function focusNow() {
    set({ focusSeq: get().focusSeq + 1, cameraFree: false });
  }

  // Focus, route and per-seat bookkeeping shared by local and online updates.
  function track(game: GameState, localPlayerId: PlayerId | null) {
    const prev = get().game;
    const turnChanged = !prev || prev.current !== game.current;
    const mine = game.players[game.current]?.id === localPlayerId;
    const phaseChanged = prev?.phase.kind !== game.phase.kind;
    // Back to the train when a trip is ready to roll and again once the roll is in.
    const refocus =
      mine &&
      phaseChanged &&
      (game.phase.kind === "move" || game.phase.kind === "moving");
    // Only ever turned on from the trip card; kept until the turn or phase moves on.
    const overview = !turnChanged && !phaseChanged && get().overview;
    const overviewEnded = get().overview && !overview;
    const focus = turnChanged || refocus || overviewEnded;
    // A turn handed over mid-game holds the camera on the last move for a moment.
    const pause = prev !== null && turnChanged;
    const { autoRoute, auctionDropout } = reconcileSeatPrefs(prev, game, {
      autoRoute: get().autoRoute,
      auctionDropout: get().auctionDropout,
    });
    set({
      game,
      localPlayerId,
      autoRoute,
      showRoute: turnChanged ? false : get().showRoute,
      focusSeq: focus && !pause ? get().focusSeq + 1 : get().focusSeq,
      cameraFree: focus && !pause ? false : get().cameraFree,
      overview,
      auctionDropout,
    });
    if (pause) {
      if (pauseTimer) clearTimeout(pauseTimer);
      pauseUntil = performance.now() + TURN_PAUSE_MS;
      pauseTimer = setTimeout(() => {
        pauseTimer = null;
        focusNow();
      }, TURN_PAUSE_MS);
    }
  }

  function setGame(game: GameState) {
    track(game, soloPlayerId(game));
    writeSave(game);
    schedule();
  }

  const fresh = {
    sheet: null,
    error: null,
    selectedRailroad: null,
    overview: false,
  } as const;

  return {
    mode: "local",
    screen: "menu",
    game: null,
    localPlayerId: null,
    prefs: loadPrefs(),
    autoRoute: false,
    showRoute: false,
    auctionDropout: null,
    selectedRailroad: null,
    frameSeq: 0,
    sheet: null,
    error: null,
    focusSeq: 0,
    overview: false,
    cameraFree: false,

    newGame(opts) {
      const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
      const game = createGame({
        seed,
        declareAmount: opts.declareAmount,
        players: buildPlayers(opts),
      });
      get().setPrefs({
        name: opts.name,
        color: opts.color,
        opponents: opts.opponents,
        declareAmount: opts.declareAmount,
      });
      set({
        mode: "local",
        screen: "game",
        game: null,
        ...fresh,
      });
      setGame(game);
    },

    continueGame() {
      const game = loadSave();
      if (!game) return;
      set({
        mode: "local",
        screen: "game",
        game: null,
        ...fresh,
      });
      setGame(game);
    },

    quitToMenu() {
      stopTimer();
      if (get().mode === "online") {
        useNet.getState().leaveRoom();
        return;
      }
      set({ screen: "menu", sheet: null });
    },

    dispatch(action) {
      if (get().mode === "online") {
        useNet.getState().sendAction(action);
        return;
      }
      const game = get().game;
      if (!game) return;
      const r = apply(game, action);
      if (r.error !== undefined) {
        set({ error: r.error });
        return;
      }
      setGame(r.state);
    },

    setPrefs(prefs) {
      const next = { ...get().prefs, ...prefs };
      set({ prefs: next });
      try {
        storage()?.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      schedule();
    },

    setAutoRoute(mode) {
      set({ autoRoute: mode });
      if (get().mode === "online")
        useNet.getState().setPrefs({ autoRoute: mode });
      else schedule();
    },

    toggleRoute() {
      set({ showRoute: !get().showRoute });
    },

    dropOutOfAuction() {
      const game = get().game;
      if (!game) return;
      set({ auctionDropout: auctionKey(game) });
      if (get().mode === "online")
        useNet.getState().setPrefs({ dropOutOfAuction: true });
      else schedule();
    },

    selectRailroad(id, opts) {
      set({
        selectedRailroad: id,
        frameSeq: id && opts?.frame ? get().frameSeq + 1 : get().frameSeq,
      });
    },

    setSheet(sheet) {
      set({ sheet });
    },

    clearError() {
      set({ error: null });
    },

    requestFocus() {
      set({ focusSeq: get().focusSeq + 1, overview: false, cameraFree: false });
    },

    toggleOverview() {
      if (get().overview) get().requestFocus();
      else set({ overview: true, selectedRailroad: null });
    },

    receiveGame(game, localPlayerId) {
      if (get().mode !== "online") {
        stopTimer();
        set({ mode: "online", game: null, ...fresh });
      }
      if (!game) {
        set({ game: null, localPlayerId, screen: "menu" });
        return;
      }
      track(game, localPlayerId);
      set({ screen: "game" });
    },

    receivePrefs(prefs) {
      const autoRoute = prefs?.autoRoute ?? false;
      const auctionDropout = prefs?.auctionDropout ?? null;
      if (
        get().autoRoute !== autoRoute ||
        get().auctionDropout !== auctionDropout
      )
        set({ autoRoute, auctionDropout });
    },

    leaveOnline() {
      if (get().mode !== "online") return;
      set({
        mode: "local",
        screen: "menu",
        game: null,
        localPlayerId: null,
        autoRoute: false,
        showRoute: false,
        auctionDropout: null,
        ...fresh,
      });
    },
  };
});
