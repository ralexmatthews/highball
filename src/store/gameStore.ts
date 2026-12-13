import { create } from "zustand";
import { BOARD } from "../data/board.ts";
import {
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
  reconcileSeatPrefs,
  soloSeat,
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
  autoRoute: boolean;
  // Highlight the suggested route. Off by default and reset each turn.
  showRoute: boolean;
  // Auction the human dropped out of; their turns in it pass automatically.
  auctionDropout: string | null;
  showOwnership: boolean;
  // Highlight every railroad the human owns.
  showMyNetwork: boolean;
  selectedRailroad: string | null;
  // Bumped when the camera should frame the selected railroad.
  frameSeq: number;
  sheet: Sheet;
  error: string | null;
  focusSeq: number;
  newGame: (opts: NewGameOptions) => void;
  continueGame: () => void;
  quitToMenu: () => void;
  dispatch: (action: Action) => void;
  setPrefs: (prefs: Partial<Prefs>) => void;
  setAutoRoute: (on: boolean) => void;
  toggleRoute: () => void;
  dropOutOfAuction: () => void;
  toggleOwnership: () => void;
  toggleMyNetwork: () => void;
  selectRailroad: (id: string | null, opts?: { frame?: boolean }) => void;
  setSheet: (sheet: Sheet) => void;
  clearError: () => void;
  requestFocus: () => void;
  // Online: the room's game (null in the lobby) and this device's player.
  receiveGame: (game: GameState | null, localPlayerId: PlayerId | null) => void;
  // Online: this seat's server-side prefs.
  receivePrefs: (
    prefs: { autoRoute: boolean; auctionDropout: string | null } | null,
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

// Railroads lit up on the board: the selected one plus, when shown, the local player's network.
export function highlightedRailroads(
  s: Pick<
    GameStore,
    "game" | "selectedRailroad" | "showMyNetwork" | "localPlayerId"
  >,
): string[] {
  const ids = new Set<string>();
  if (s.showMyNetwork && s.game)
    for (const id of myRailroads(s.game, s.localPlayerId)) ids.add(id);
  if (s.selectedRailroad) ids.add(s.selectedRailroad);
  return [...ids];
}

export function myRailroads(game: GameState, me: PlayerId | null): string[] {
  return me ? ownedRailroads(game, me) : [];
}

// In single-player the one human is the local player.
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
    timer = setTimeout(() => {
      timer = null;
      if (get().game === game) get().dispatch(next.action);
    }, next.delay);
  }

  function stopTimer() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  // Focus, route and per-seat bookkeeping shared by local and online updates.
  function track(game: GameState, localPlayerId: PlayerId | null) {
    const prev = get().game;
    const turnChanged = !prev || prev.current !== game.current;
    const mine = game.players[game.current]?.id === localPlayerId;
    const startedMoving =
      mine && game.phase.kind === "move" && prev?.phase.kind !== "move";
    const { autoRoute, auctionDropout } = reconcileSeatPrefs(prev, game, {
      autoRoute: get().autoRoute,
      auctionDropout: get().auctionDropout,
    });
    set({
      game,
      localPlayerId,
      autoRoute,
      showRoute: turnChanged ? false : get().showRoute,
      focusSeq:
        turnChanged || startedMoving ? get().focusSeq + 1 : get().focusSeq,
      auctionDropout,
    });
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
    showMyNetwork: false,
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
    showOwnership: false,
    showMyNetwork: false,
    selectedRailroad: null,
    frameSeq: 0,
    sheet: null,
    error: null,
    focusSeq: 0,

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

    setAutoRoute(on) {
      set({ autoRoute: on });
      if (get().mode === "online")
        useNet.getState().setPrefs({ autoRoute: on });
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

    toggleOwnership() {
      set({ showOwnership: !get().showOwnership });
    },

    toggleMyNetwork() {
      const { game, showMyNetwork, frameSeq, localPlayerId } = get();
      if (showMyNetwork) {
        set({ showMyNetwork: false });
        return;
      }
      if (!game || myRailroads(game, localPlayerId).length === 0) {
        set({ error: "You don't own any railroads yet." });
        return;
      }
      set({
        showMyNetwork: true,
        selectedRailroad: null,
        frameSeq: frameSeq + 1,
      });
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
      set({ focusSeq: get().focusSeq + 1 });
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
