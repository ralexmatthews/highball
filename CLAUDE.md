# CLAUDE.md

Single-player (human vs bots) dice-driven railroad board game. Vite + React 19 + three.js (R3F) SPA. See README.md for rules, architecture, and roadmap. Keep the README roadmap current as phases land.

## Commands

- `pnpm check`: typecheck + lint + format check + tests. Run it before calling work done.
- `pnpm test` / `pnpm test:watch`, `pnpm lint` (`lint:fix`), `pnpm format`, `pnpm dev`, `pnpm build`
- Use pnpm, never npm or yarn.

## Architecture rules

- `src/engine/` is pure TypeScript: no React, three.js, DOM, `Date.now()`, or `Math.random()`. All randomness goes through `engine/rng.ts`, with RNG state stored in `GameState`. Same seed + same actions = same game.
- Engine API shape: `apply(state, action) => { state } | { error }`, `legalActions(state)`, plus query helpers (routes, fees, payouts). Never mutate the input state.
- `GameState` must be plain JSON-serializable data (no classes, Maps, or functions) so saves and replays work.
- Actions are a discriminated union on `type`. Add a new action by extending the union and handling it in the reducer, with tests.
- Bots in `src/bots/` only produce Actions through the public engine API. They read state but never write it.
- `src/render/` and `src/ui/` read from the zustand store and dispatch actions. No game logic there. If a component computes a rule (fees, legality, payouts), move that into the engine.
- In the render loop, don't set React state per frame. Use refs and `useFrame` for animation, and instancing for many repeated meshes (mileposts, ties).
- Gameplay numbers belong in `src/engine/constants.ts`, not inline.
- Map data in `src/data/` is authored as railroad waypoint routes. Mileposts, payouts, and destination tables are derived from it by code, never hand-typed.

## Originality (hard constraint)

Mechanics are in the style of Rail Baron/Boxcars, but this is an original game. Do not reproduce that game's board layout, railroad roster or routes, payoff chart, destination tables, rules text, art, or name. Use fictional railroad companies, real geography from `us-atlas`, and generated tables. The working title is "Highball".

## Testing

- Tests sit next to their source as `*.test.ts` (Vitest, node environment).
- The engine and data validation need thorough tests. Seed the RNG to make tests deterministic.
- Bot changes: check them with headless bot-vs-bot simulations once `sim` exists, not just unit tests.

## Style

- Formatting is owned by oxfmt (single quotes, no semicolons, width 100). Don't hand-format.
- Named exports. Import with explicit `.ts`/`.tsx` extensions.
- Strict TS with `noUncheckedIndexedAccess`: handle `undefined` from indexing instead of reaching for `!`, except in tests.
- Comments are brief and only where they add something.
