import { create } from "zustand";
import { BOARD } from "../data/board.ts";
import {
  apply,
  createGame,
  PLAYER_COLORS,
  STATE_VERSION,
  type Action,
  type GameState,
  type PlayerColor,
  type PlayerSetup,
} from "../engine/index.ts";
import { auctionKey, nextAutoAction, type BotSpeed } from "./automation.ts";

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
}

export interface GameStore {
  screen: "menu" | "game";
  game: GameState | null;
  prefs: Prefs;
  autoRoute: boolean;
  // Auction the human dropped out of; their turns in it pass automatically.
  auctionDropout: string | null;
  showOwnership: boolean;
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
  dropOutOfAuction: () => void;
  toggleOwnership: () => void;
  selectRailroad: (id: string | null, opts?: { frame?: boolean }) => void;
  setSheet: (sheet: Sheet) => void;
  clearError: () => void;
  requestFocus: () => void;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadSave(): GameState | null {
  const raw = storage()?.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    const g = JSON.parse(raw) as GameState;
    return g.version === STATE_VERSION &&
      g.board === BOARD.signature &&
      g.phase.kind !== "gameOver"
      ? g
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
    const { game, prefs, autoRoute, auctionDropout, screen } = get();
    if (!game || screen !== "game") return;
    const next = nextAutoAction(game, {
      speed: prefs.speed,
      autoRoute,
      auctionDropout,
    });
    if (!next) return;
    timer = setTimeout(() => {
      timer = null;
      if (get().game === game) get().dispatch(next.action);
    }, next.delay);
  }

  function setGame(game: GameState) {
    const prev = get().game;
    const turnChanged = !prev || prev.current !== game.current;
    const human = !game.players[game.current]?.isBot;
    const startedMoving =
      human && game.phase.kind === "move" && prev?.phase.kind !== "move";
    set({
      game,
      autoRoute:
        game.phase.kind === "moving" && !turnChanged ? get().autoRoute : false,
      focusSeq:
        turnChanged || startedMoving ? get().focusSeq + 1 : get().focusSeq,
      auctionDropout:
        auctionKey(game) === get().auctionDropout ? get().auctionDropout : null,
    });
    writeSave(game);
    schedule();
  }

  return {
    screen: "menu",
    game: null,
    prefs: loadPrefs(),
    autoRoute: false,
    auctionDropout: null,
    showOwnership: false,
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
        screen: "game",
        game: null,
        sheet: null,
        error: null,
        selectedRailroad: null,
      });
      setGame(game);
    },

    continueGame() {
      const game = loadSave();
      if (!game) return;
      set({
        screen: "game",
        game: null,
        sheet: null,
        error: null,
        selectedRailroad: null,
      });
      setGame(game);
    },

    quitToMenu() {
      if (timer) clearTimeout(timer);
      timer = null;
      set({ screen: "menu", sheet: null });
    },

    dispatch(action) {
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
      schedule();
    },

    dropOutOfAuction() {
      const game = get().game;
      if (!game) return;
      set({ auctionDropout: auctionKey(game) });
      schedule();
    },

    toggleOwnership() {
      set({ showOwnership: !get().showOwnership });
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
  };
});
