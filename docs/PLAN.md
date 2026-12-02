# Highball MVP plan

Living plan for the MVP. Each Ralph-loop iteration should read this first, pick up the next unchecked
milestone, and tick items off as they land. Keep it current.

## Goal

A playable single-player (human vs 1–5 bots) game in the browser, in the style of Boxcars / Rail
Baron, optimized for phones in landscape. The user must be able to:

1. Load the site
2. Pick a color
3. Start a game
4. Go through setup (home city for every player)
5. Play a whole turn: rolling for a destination, rolling to move, bonus rolls
6. Buy railroads or upgrade trains
7. Make route decisions at intersections
8. Pay and get paid user fees (bank and other players' railroads)
9. Declare for home and win

Board and pieces should evoke the real thing (cream paper board, pastel regions, black city squares,
small black milepost dots, colored dotted/dashed rail lines, wooden locomotive tokens, round marker
discs), but the content is original per CLAUDE.md: fictional railroad companies, our own route
network, our own region partition, generated destination tables and payoffs, and the title "Highball".

## Rules spec (our implementation, in our own words)

Numbers live in `src/engine/constants.ts`.

### Setup

- Each player gets $20,000 and a Freight train. Seat order: human first, then bots (no "roll for first").
- Home city: on each player's first turn they roll for a region (colored die odd/even + sum of two
  white dice, looked up in the generated region table). They then **choose** any city in that region
  that isn't already someone's home. Train and both marker discs go there.
- Bots choose the best-connected free city in the region.

### Rolling for a destination (start of every trip)

- Roll 1: region table. If the rolled region is the region the train is currently in, the player may
  pick any region instead (or keep it).
- Roll 2: that region's city table.
- If the destination equals the current city, the player loses the turn (trip not started; next turn
  they roll again).
- The trip origin is the current city. Movement starts the same turn.

### Movement

- Roll the two white dice, move exactly that many dots, unless the train reaches its destination, which
  ends movement immediately (remaining dots are lost).
- Moving dot to dot must follow a rail line (an edge of one railroad). Where several railroads run
  between the same two dots, the player picks which. Lines can be switched at any dot.
- **Once-per-turn rule:** a specific edge (railroad + dot pair) can't be used twice in one turn. Using a
  different railroad between the same dots is fine. Resets each turn (and for the departure leg after a
  mid-turn arrival).
- If no legal edge remains (dead end with all edges used), movement stops early. This should be rare
  with our network but must not soft-lock.
- **Bonus turn** (at most one per turn, mandatory): after the normal move, roll the colored die and move
  that many if any of these hold:
  - Rolled 6-6 ("boxcars") on the white dice,
  - Owned an Express at the start of the turn and rolled any doubles,
  - Owned a Super Chief at the start of the turn (always).
- If the train arrives during the normal move and a bonus is due: collect payoff, pay fees for the
  segment, optionally buy, roll a new destination, then use the bonus roll on the new trip.

### User fees (settled at the end of each turn)

- Own railroads: free.
- Bank-owned railroads: $1,000 to the bank, once per turn no matter how many bank lines were used.
- Another player's railroads: $5,000 to that player, once per turn per owner no matter how many of
  their lines were used. Once every railroad has been sold at least once (sticky flag), this becomes
  $10,000 for the rest of the game.
- **Establishment:** a train sitting on railroad R when R's fee rises (R bought by someone else, or the
  $10,000 switch) keeps paying the old rate for R as long as every move it makes stays on R. The first
  move on a different railroad ends establishment. If one owner has several of the lines used, the
  traveler pays that owner the highest applicable rate once.
- Order on arrival: collect payoff, then pay fees, then purchase.

### Payoffs

- Paid on arrival at the destination, from the trip origin to the destination.
- Our payoff table is generated: `round500(PAYOUT_BASE + PAYOUT_PER_DOT * shortestDots(origin, dest))`
  where `shortestDots` is the milepost distance over the whole network (ignoring ownership).

### Purchasing (only right after collecting a payoff, at most one item)

- A railroad still owned by the bank, at its price, or
- Express ($4,000) if not owned, or Super Chief ($40,000) if not owned (full price even with Express).
- Must have the cash; can't sell to raise money for a purchase.

### Debt, selling, auctions, elimination

- If a player can't pay fees at end of turn, they must sell railroads until they can.
- Selling is by auction among the other players: bidding goes around in seat order starting left of
  the seller; minimum bid is half the price; bids are multiples of $500 and must beat the last bid; a
  player who passed may bid again when it comes back around; ends when everyone else has passed in a
  row. Winner pays the seller. If nobody bids, the bank buys it for half price.
- If the player has no railroads left and still can't pay, they're out. Creditors get what cash there
  is (bank makes up the rest to other players). Their railroads (none by then) stay with the bank.
- Trains (Express/Super Chief) can never be sold.

### Declaring and winning

- A player may declare for home when they have at least the declare amount (default $200,000), are at
  their previous destination, and are about to roll a new destination. Must decide before rolling.
- If they're in their home city when declaring, they win immediately.
- A declarer still rolls an "alternate destination" but heads home. Passing through the alternate pays
  nothing.
- **Rover play:** the first other player whose train moves onto or through the declarer's dot collects
  $50,000 from the declarer. The declarer is no longer declared and now heads for the alternate
  destination.
- If a declarer drops below the declare amount, they're no longer declared and head for the alternate.
- Arriving home while declared: stop, pay fees; if still at or above the declare amount, they win. (If
  they fall short they're undeclared and continue to the alternate destination.)
- Arriving at the alternate destination after losing declared status pays origin-of-declaration →
  alternate.
- Game also ends if only one non-bankrupt player remains.

### Options on the new-game screen

- Your color (6 wooden token colors: red, blue, green, yellow, black, white).
- Opponents: 1–5 bots.
- Game length: declare amount $100k (short) / $150k / $200k (classic). Default $200k.
- Bot speed: normal / fast.

## Map content (original)

- **Projection:** cities and states use `geoAlbersUsa().scale(1300).translate([487.5, 305])`, matching
  `us-atlas/states-albers-10m.json` (975×610). Alaska and Hawaii are dropped.
- **Regions (7, our own partition by state):** Northeast, Southeast, Great Lakes, Gulf, Heartland,
  Mountain, Pacific. Each 8–14 cities (must be ≤ 22 so every city gets a table slot).
- **Cities:** ~75 real US cities with lat/lon, a region and a weight (rough size class 1–3). Twin cities
  share a single dot (e.g. "Minneapolis–St. Paul", "San Francisco–Oakland").
- **Railroads:** ~24 fictional companies, each with name, short code (2–4 letters, not matching any
  historical roster), color and line style (`dots`, `dashes`, `squares`, `dash-dot`). Each is authored
  as one or more ordered waypoint lists of city ids (and a few named junction ids with lat/lon).
- **Milepost generation (`src/data/board.ts`):** for every consecutive waypoint pair, a leg keyed by
  the unordered pair. Dot count per leg = `max(1, round(miles / MILES_PER_DOT))`, dots evenly spaced in
  projected space. Legs with the same key are shared by all railroads using them, so parallel lines
  share dots (rendered as offset parallel colored lines).
- **Graph:** `nodes[]` (`{ id, x, y, cityId? }`), `edges[]` (`{ id, a, b, railroad }`), adjacency
  `nodeEdges[nodeId] -> edgeId[]`. Built once at module load, deterministic, not stored in GameState.
- **Derived tables:**
  - Region table and per-region city tables: 22 slots (odd/even × sums 2–12, slot probability =
    P(sum)/2). Greedy largest-deficit assignment of slots to targets weighted by city weights (regions
    weighted by total city weight). Every city gets ≥1 slot.
  - Payoffs: all-pairs BFS from each city node (cached).
  - Railroad prices: `clamp(round1000(PRICE_PER_DOT * dots + PRICE_PER_CITY_WEIGHT * cityWeightServed), 4000, 40000)`.
- **Validation tests:** graph connected; every city reachable and has a dot; every railroad's edges form
  one connected component; no zero-length legs; every table covers all 22 slots with valid ids; all
  cities appear in their region table; prices in range; coast-to-coast distance in a sane band (40–70
  dots); no railroad code or name matches a historical-roster blocklist.

## Engine design (`src/engine/`, pure TS)

### Files

- `rng.ts`: existing mulberry32 (`rollDie`).
- `constants.ts`: money, fees, prices, dot scale, payout formula params, declare options.
- `types.ts`: `GameState`, `Player`, `Phase`, `Action`, `LogEntry`, ids.
- `setup.ts`: `createGame(options) -> GameState`.
- `board.ts` helpers over the data graph: `edgesFrom(node)`, `otherEnd(edge, node)`, `regionOfNode`.
- `routes.ts`: `shortestDots(a, b)`, `payout(origin, dest)`, `legalSteps(state)` (edges usable from the
  current dot this turn), `planRoute(state, playerId, target, {avoidFees})` (Dijkstra with a cost of
  dots + fee penalty, respecting once-per-turn for the first leg) used by bots and by the human's
  "auto-route" suggestion.
- `fees.ts`: per-turn usage accounting and settlement (`computeFees(state, playerId)`).
- `reducer.ts`: `apply(state, action) => { state } | { error }`; one handler per action.
- `legal.ts`: `legalActions(state)` for the current actor (used by bots and tests).
- `index.ts`: public API barrel.

### Core state (plain JSON)

```ts
interface Player {
  id: string
  name: string
  color: PlayerColor
  isBot: boolean
  cash: number
  train: 'freight' | 'express' | 'superchief'
  home: CityId | null
  at: NodeId | null
  origin: CityId | null
  destination: CityId | null
  declared: boolean
  alternate: CityId | null
  declaredFrom: CityId | null
  established: { railroad: RailroadId; rate: number } | null
  out: boolean
}
interface TurnState {
  usedEdges: EdgeId[] // once-per-turn
  path: NodeId[] // dots visited this turn (animation + rover "through")
  usage: { railroad: RailroadId; rate: number }[] // fee accounting
  white: [number, number] | null
  red: number | null
  movesLeft: number
  bonusDue: boolean
  bonusUsed: boolean
  arrivedThisTurn: boolean
}
interface GameState {
  version: 1
  seed: number
  rng: RngState
  options: GameOptions
  players: Player[]
  current: number
  turnNumber: number
  owners: Record<RailroadId, string | null>
  allSoldOnce: boolean
  turn: TurnState
  phase: Phase
  log: LogEntry[]
  winner: string | null
  lastRoll: RollRecord | null // for dice UI
}
```

### Phase machine (`phase.kind`)

| Phase                   | Actor actions                                                 |
| ----------------------- | ------------------------------------------------------------- |
| `homeRegion`            | `rollRegion`                                                  |
| `homeCity {region}`     | `chooseHome {city}`                                           |
| `startTrip`             | `declare` (if eligible), `rollRegion`                         |
| `chooseRegion {rolled}` | `pickRegion {region}` (any region, including rolled)          |
| `destCity {region}`     | `rollCity`                                                    |
| `move` (needs roll)     | `rollMove`                                                    |
| `moving`                | `step {edge}` (one dot); UI may batch via multiple dispatches |
| `bonus`                 | `rollBonus`                                                   |
| `purchase`              | `buyRailroad {id}`, `buyTrain {kind}`, `skipPurchase`         |
| `debt {owed}`           | `startAuction {railroad}`                                     |
| `auction {...}`         | `bid {amount}`, `passBid` (actor = bidder in turn)            |
| `gameOver`              | none                                                          |

Turn end is internal: after movement (and bonus) finishes and fees settle, the reducer advances to the
next non-out player and sets their phase (`homeRegion` if no home yet, else `startTrip` if no
destination, else `move`). Losing a turn (rolled own city) also ends the turn.

Fee settlement happens at end of turn (and on arrival before purchase, for the segment so far, so the
purchase uses the post-fee cash). If cash is short, phase becomes `debt` and the turn resumes after
it's resolved.

`actor(state)` returns who must act (current player, or the bidder during an auction). Every action
carries `player` and the reducer rejects actions from the wrong actor.

### Determinism

All dice via `rollDie(state.rng)`; the reducer threads the RNG. Same seed + actions = same game. Tests
seed explicitly.

## Bots (`src/bots/`)

`chooseAction(state, playerId): Action`, using only engine queries.

- Home: free city in region with most incident railroads.
- Region choice when allowed: region whose average payoff from here is highest.
- Movement: follow `planRoute` to the target with fee-aware cost (own/bank cheap, foreign costs a
  penalty equal to the fee in dots-equivalent), recomputed each step.
- Purchase priority: Express early if cash ≥ $4k + reserve; railroads scored by
  `(cities served weight + connectivity to owned network) / price`, buy best if cash after ≥ reserve;
  Super Chief when cash ≥ $40k + reserve and owns ≥ 3 railroads.
- Declare as soon as eligible.
- Auctions: bid up to a value estimate (price × 0.75 if useful) if cash allows, else pass.
- Debt: auction the lowest-value railroad.
- `src/bots/sim.ts` (+ `pnpm sim`): runs N bot-only games headless, prints turns, winner, cash curve.
  A test runs a few seeded games to completion and checks invariants.

## Store (`src/store/`)

- zustand store: `{ screen: 'menu' | 'game', game: GameState | null, ui: {...} }`.
- `dispatch(action)`: `apply`, on error keep state and surface toast; on success persist to
  `localStorage` and schedule bots.
- Bot pacing: when `actor` is a bot, `setTimeout(botDelay)` then dispatch the bot's action. Movement
  steps paced per dot so the renderer can animate.
- Human auto-steps: when the human is `moving` and there is exactly one legal step (or the human
  chose "auto-route"), the store auto-dispatches `step` with a short delay. When there are several
  options at a dot, it waits for the human's choice.
- Save/continue: one `localStorage` key with the GameState.

## Rendering (`src/render/`, R3F)

- Scene units: board 975×610 scaled by 0.01 → 9.75×6.1 plane on a dark wood table.
- **Base map texture** (CanvasTexture drawn once with `d3-geo` path on a 2D canvas, 4096×2560 or less
  on small `maxTextureSize`): pale blue-gray water, cream land, pastel region fills, thin gray state
  lines, brown region borders, big serif region labels, title cartouche "HIGHBALL".
- **Track:** per railroad, one `InstancedMesh` of marks (circles for `dots`, boxes for `dashes`/
  `squares`) placed along each edge, offset sideways when a leg is shared. Crisp at any zoom.
- **Dots:** one `InstancedMesh` of small black discs for mileposts; cities as black squares (bigger
  for weight 3).
- **City labels:** one canvas atlas of all names, one merged quad geometry laid flat on the board.
- **Ownership:** a translucent owner-colored ribbon under owned railroads' lines (toggle in HUD).
- **Pieces:** locomotive silhouette `ExtrudeGeometry` with bevel, wood-like `MeshStandardMaterial` in
  player color; Express/Super Chief variants (longer silhouette). Two marker discs per player (origin
  and destination). Soft shadows from one directional light.
- **Highlights:** the active player's suggested route (glowing dots), and during `moving` with
  multiple options, pulsing rings on each candidate next dot, tappable.
- **Animation:** token position eases along `turn.path` with refs + `useFrame` (no per-frame React
  state).
- **Camera:** perspective, tilted ~35° from straight down; `MapControls` with rotate disabled, pan +
  pinch zoom, clamped to board. "Follow" eases to the active token when a turn starts.

## UI (`src/ui/`, HTML overlay)

Landscape phone first (≈ 844×390 CSS px), scales up to desktop.

- **Menu screen:** title, color picker (token swatches), opponents stepper, game length, bot speed,
  Start; Continue if a save exists.
- **HUD:**
  - Top strip: player chips (color, name, cash, train icon, home, "Declared" badge, active highlight).
    Tap opens player sheet (owned railroads).
  - Right action panel (≈ 220px): current prompt text, dice (3 dice, red one distinct), primary
    action buttons for the phase, trip info (origin → destination, payoff).
  - Bottom-left: Railroads sheet (all companies, price, owner, color swatch), Log sheet, Menu.
  - Toasts for fees paid/received, payoffs, purchases, rover catches.
- **Dialogs/sheets:** home city picker (also tap city on map), region picker, purchase sheet,
  auction bid sheet, debt sheet, game over.
- **Route choice:** when moving and several edges are legal, the panel lists options
  ("CPL → toward Denver · own", "GSR → toward Omaha · $5,000 to Blue") and the board shows rings;
  plus an "Auto" button (cheapest route) that keeps auto-stepping until the next decision point
  differs from the plan.
- **Portrait:** overlay asking to rotate, with "continue anyway".
- Safe-area insets, `100dvh`, no page scroll, `touch-action: none` on the canvas.

## Testing

- Engine: unit tests per rule (setup/home choice, region rules incl. same-region choice, same-city lost
  turn, exact movement, arrival stops, once-per-turn, bonus conditions for each train, mid-turn arrival
  with bonus, bank fee once, foreign fee per owner, $10k switch sticky, establishment, payoff on
  arrival, purchase only after payoff and one item, train upgrades, debt → auction → bank buy-back,
  elimination, declare eligibility, home-at-declare win, rover via "through", undeclare below
  threshold, alternate destination payoff, win after fees, last player standing).
- Data: validation suite above.
- Bots: seeded full games finish with a winner within a turn cap, no illegal actions, cash never
  negative.
- Store: dispatch/pacing logic covered via pure helpers where possible.
- `pnpm check` green before calling anything done; browser verification of the full flow on a
  landscape phone viewport (844×390) and desktop.

## Milestones (one or two per iteration)

- [x] **M0 Plan** (iteration 1): rules extracted, this plan, formatter ignores `.claude`.
- [x] **M1 Map data:** cities, regions, railroads, board builder, tables, prices, validation tests.
- [x] **M2 Engine core:** types, constants, setup, home/destination rolls, movement, once-per-turn,
      bonus, payoffs, fees incl. establishment, purchase, turn advance. Tests.
- [x] **M3 Engine endgame + bots:** debt/auction/elimination, declare/rover/alternate/win;
      `legalActions`; bot policy; sim; full-game tests.
- [x] **M4 Store + board render:** zustand store with bot pacing and persistence; base map texture,
      tracks, dots, cities, labels, camera.
- [x] **M5 Pieces + interaction:** tokens, discs, animation, route-choice rings, tap city to pick home.
- [x] **M6 HUD + flows:** menu, HUD, all phase panels and sheets, toasts, log, game over, portrait
      overlay.
- [x] **M7 Verify + polish:** play full game in the browser at phone and desktop sizes, fix bugs,
      performance (DPR cap, shadow size), README roadmap/rules update.
- [x] **M8 Final check:** `pnpm check` green, `pnpm build` OK, every goal bullet demonstrated.

## Status and next steps

Done in iteration 2: map data, engine, bots + sim, store, 3D board, pieces, HUD. `pnpm check` and
`pnpm build` pass. Verified in the browser at 844×390: menu → color → start → home region roll →
home city pick (panel or map rings) → destination roll incl. own-region pick → move with route
choices at cities (panel list + pegs on the board), auto-continue between cities, bank fee paid,
bots take their turns.

Iteration 3: browser-verified, via crafted saves, buying a railroad and an Express, paying another
player's line ($5,000 to Casey), receiving fees from bots, debt → auction with bots bidding, the human
bidding/passing/dropping out of a bot's auction, declaring, rolling an alternate, arriving home and
the win screen. Desktop (1280×800) layout and the portrait rotate overlay checked. Added "Drop out of
this auction" (auto-pass) since the rules let passers re-enter every round.

Possible follow-ups: smarter bots, sound, undo for misclicks, a real-device touch pass, game-length
tuning (bot games take ~65 turns each at $200k).

Verification tip: when the browser pane is hidden, WebGL frames don't draw. In dev the R3F state is
on `window.r3fDebug`; run `for (let i = 0; i < 60; i++) window.r3fDebug.advance(performance.now() + i * 16)`
before taking a screenshot.

## Risks

- Network authoring is the largest manual task: keep routes plausible and connected; validation tests
  catch breakage.
- Phone GPU: cap DPR at 2, single shadow-casting light with a small shadow map, instancing everywhere.
- Long games: the declare-amount option keeps play time reasonable; fast bots.
- Text in WebGL without a bundled font: use canvas-drawn label atlas and HTML overlay for UI.
