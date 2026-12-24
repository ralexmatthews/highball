# CLAUDE.md

Single-player (human vs bots) dice-driven railroad board game. Vite + React 19 + three.js (R3F) SPA. See README.md for rules, architecture, and roadmap. Keep the README roadmap current as phases land.

## Commands

- `pnpm check`: typecheck + lint + format check + tests. Run it before calling work done.
- `pnpm dev:mp` runs the multiplayer server and Vite together. Postgres tests need `docker compose up -d` and `TEST_DATABASE_URL` (see docs/DEPLOY.md); otherwise they're skipped.
- `pnpm test` / `pnpm test:watch`, `pnpm lint` (`lint:fix`), `pnpm format`, `pnpm dev`, `pnpm build`
- Use pnpm, never npm or yarn.

## Architecture rules

- `src/engine/` is pure TypeScript: no React, three.js, DOM, `Date.now()`, or `Math.random()`. All randomness goes through `engine/rng.ts`, with RNG state stored in `GameState`. Same seed + same actions = same game.
- Engine API shape: `apply(state, action) => { state } | { error }`, plus query helpers: `legalSteps(state)`, the `can*` checks (`canBuyRailroad`, `canDeclare`, ...), routes (`planRoute`), fees and payouts. Never mutate the input state.
- `GameState` must be plain JSON-serializable data (no classes, Maps, or functions) so saves and replays work.
- Actions are a discriminated union on `type`. Add a new action by extending the union and handling it in the reducer, with tests.
- Bots in `src/bots/` only produce Actions through the public engine API. They read state but never write it.
- `src/render/` and `src/ui/` read from the zustand store and dispatch actions. No game logic there. If a component computes a rule (fees, legality, payouts), move that into the engine.
- In the render loop, don't set React state per frame. Use refs and `useFrame` for animation, and instancing for many repeated meshes (mileposts, ties).
- Gameplay numbers belong in `src/engine/constants.ts`, not inline.
- Track is hand-drawn in the editor (`editor.html`, `src/editor/`) and saved to `src/data/track.json`; edit it there, not by hand. Railroads not drawn yet fall back to their city routes in `railroads.ts`. Payouts are derived by code, never hand-typed. The exceptions are the destination tables in `tables.ts` and each railroad's `price` in `railroads.ts`: both are transcribed from the board game's charts.
- Multiplayer: `server/` is Node 24 running `.ts` directly (no build step, `erasableSyntaxOnly`). The server is authoritative: clients in online mode never call `apply` or run bots. `src/net/protocol.ts` is the wire contract shared by client and server; change it there and keep `src/net/schema.ts` (server-only valibot) in sync, since a compile-time check enforces it. Room logic in `server/room.ts` stays pure, with time, randomness and hashing injected. Online play must never write the single-player save.
- `src/pwa/` is the service worker for offline play. Page loads stay network-first, since multiplayer reloads depend on it, and `/api` and `/ws` are never cached.
- Railroad colors and line patterns (8 colors x 4 patterns) are assigned by code in `src/data/railroadStyles.ts` so railroads meeting at a city differ; don't hand-pick them in `railroads.ts`.

## Originality

This game is meant to be a 1-to-1 faithful implementation of the Rail Baron/Boxcars, the board game. While the board game is intellectual property, it is both not available in a digital version, and I also own the board game in real life. This is only ever going to be used by me, and I am never going to make money on this. It is more a passion project born out of the love of my favorite game that no one will ever play with me in real life.

## Testing

- Tests sit next to their source as `*.test.ts` (Vitest, node environment).
- The engine and data validation need thorough tests. Seed the RNG to make tests deterministic.
- Bot changes: check them with headless bot-vs-bot simulations (`pnpm sim [games]`), not just unit tests. A strategy should win 17-33% of four-bot games.

## Style

- Formatting is owned by Prettier with its default settings (double quotes, semicolons, width 80). Don't hand-format.
- Named exports. Import with explicit `.ts`/`.tsx` extensions.
- Strict TS with `noUncheckedIndexedAccess`: handle `undefined` from indexing instead of reaching for `!`, except in tests.
- Comments are brief and only where they add something.
