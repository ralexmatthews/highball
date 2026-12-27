# Highball

_(working title)_

A railroad tycoon board game in the browser: you against bots on a 3D tabletop map of the United States, a living-room game where the TV shows the board and everyone plays from their phone, or the same with only the phones. Roll dice to move your train, haul freight between cities for cash, buy railroads so you pay less to travel and your rivals pay you more, then race home once you're rich.

The mechanics are in the tradition of classic dice-driven rail games like Rail Baron and Boxcars. The railroads are real mid-1950s American companies running on their historical main lines; the board, payout and destination tables, art and name are this project's own. See [Originality](#originality).

## Stack

| Concern    | Choice                                                                   |
| ---------- | ------------------------------------------------------------------------ |
| Build      | Vite 8, TypeScript 7 (strict), pnpm                                      |
| UI         | React 19 (HTML overlay for HUD, dialogs, log)                            |
| 3D         | three.js via `@react-three/fiber` + `@react-three/drei`                  |
| State      | `zustand` store wrapping a pure game engine                              |
| Map        | `us-atlas` (public-domain US Census shapes), `d3-geo`, `topojson-client` |
| Test       | Vitest                                                                   |
| Lint / fmt | oxlint, prettier                                                         |

## Scripts

```bash
pnpm dev            # dev server (single-player)
pnpm dev:mp         # multiplayer dev: server on :8787 + Vite on :5180 (see docs/DEPLOY.md)
pnpm start          # production server: serves dist/, /api and /ws
pnpm build          # typecheck + production build
pnpm test           # run tests once
pnpm test:watch     # tests in watch mode
pnpm lint           # oxlint
pnpm format         # prettier (write)
pnpm check          # typecheck + lint + format check + tests
pnpm bake:imagery <world.topo.bathy.200407.3x21600x10800.jpg>  # rebuild the realistic map photo
```

## Architecture

```
src/
  engine/   Pure TypeScript game rules. No React, no three.js, no Math.random.
  data/     Map and game data: cities, regions, railroads, track, payout/destination tables.
  bots/     Bot policies: (state, playerId) => Action, built on the engine's legal-move API.
  store/    zustand store: holds GameState, dispatches actions, paces bot turns, persists saves.
  render/   three.js scene (R3F): board, track, cities, trains, camera, picking.
  ui/       React HTML overlay: player panels, dice, buy dialogs, game log, menus, lobby, TV view.
  net/      Multiplayer wire protocol (shared with the server), validation, socket client, session.
  pwa/      Service worker for offline play: caching rules, worker events, registration.
server/     Node multiplayer server: rooms, bot scheduler, WebSocket, HTTP, Postgres store.
```

The core rule is **one-way data flow**:

```
human input / bot policy ──► Action ──► engine.apply(state, action) ──► new GameState ──► store ──► render + ui
```

- **The engine is a pure reducer.** `apply(state, action)` returns a new state or a typed error. All randomness comes from a seeded RNG stored in `GameState`, so any game can be replayed from its seed and action log. That makes it testable, savable (one JSON blob in `localStorage`), and debuggable ("replay game 1234 to turn 57").
- **Humans and bots use the same Action API.** The engine exposes query helpers (`legalSteps`, the `can*` checks, `planRoute`), and bots pick from those. Bots never touch state directly, so they can't cheat by accident.
- **The renderer only reads.** three.js objects come from store state and never hold game truth. Movement animations play a path the engine already resolved.

### Multiplayer

Jackbox-style couch play. The host device (an iPad or laptop, AirPlay-mirrored to the TV if you like) picks **Host a game**, sets up seats and bots, and starts. Phones open the site, enter the 4-letter code (or scan the QR), and each plays one seat with the usual UI. Single-player stays fully local and offline; online play never touches its save.

**Just phones** in the Host tab does the same without a TV. Whoever makes the game plays on that phone too, and sends the link or shows the QR code from it. The first person in who is connected runs the lobby (`leaderOf` in `src/net/leader.ts`), so the rest can go on if that phone drops. There is no host code: anyone playing can look up the seat codes in their menu, and `/tv/CODE` only watches.

- **The server is the source of truth.** It holds each room in memory, runs `apply`, the bots and auto-moves (the same `nextAutoAction` single-player uses), and sends each device its own view of the room. Clients never apply actions online, and the RNG is stripped from what they receive so rolls can't be predicted.
- **Built to survive a bad night:**
  - **Phone locks or the tab closes:** reopening resumes the same seat from a token in localStorage.
  - **Phone is gone:** a new device reclaims the seat with its 4-digit seat code. The host can show seat codes on the TV.
  - **Host device is lost:** any device opens `/tv/CODE` and recovers host controls with the 6-digit host code, which every seated player also sees in their menu.
  - **A player drops on their turn:** the game waits, and after 5 s anyone can let a bot play for them until they take the seat back.
  - **Server crash or redeploy:** rooms are written to Postgres after every change, and clients reconnect on their own with backoff (also on network change or when the tab comes back). A tap made while offline is sent again with the same id, so it's never applied twice.
  - **New build deployed:** clients notice and reload themselves.
- **Protocol:** `src/net/protocol.ts` is the contract, validated on the server with valibot (`src/net/schema.ts`).
- **Running it:** setup, Railway deploy and a game-night checklist are in [docs/DEPLOY.md](docs/DEPLOY.md).

### Map model

- **Cities** have a name, lat/lon, a region, a size class (square size). They're projected with `geoAlbersUsa`, matching the pre-projected `us-atlas` state shapes, so cities sit on the map correctly.
- **Regions** are shaded by state, except where the board's region lines cut through a state (TN, AL, MO, UT, SD, TX). Those cuts are lon/lat boxes in `STATE_SPLITS` (`regions.ts`), and a test checks every city lands in its own region.
- **Map styles:** Classic (pastel regions on open water) or Realistic (the photo, with ocean, Canada and Mexico fading out at the edges); neither sits on a table, picked in the main or in-game menu and saved with your prefs. Realistic draws NASA's Blue Marble (July 2004, topography and bathymetry) under the same region tints, borders and labels. The land is evened out to a mid-light tone, track gets a dark outline and dots a light rim, so they read on the photo. The photo is baked once into the board's Albers projection by `scripts/bakeImagery.ts` and committed as `public/imagery/blue-marble.webp`. Source: [NASA Visible Earth](https://visibleearth.nasa.gov/images/73751/july-blue-marble-next-generation-w-topography-and-bathymetry), imagery by Reto Stöckli, NASA Earth Observatory.
- **Railroads** are 34 historical roads of the mid-1950s (Pennsylvania, Santa Fe, Union Pacific, Southern, Katy, Cotton Belt, Florida East Coast and so on), each routed along its real main lines between board cities.
- **Track** is a graph of milepost nodes. Each edge belongs to one railroad, and parallel edges between the same two nodes are allowed when two companies run the same corridor.
- **Authoring:** track is drawn by hand in the track editor (`pnpm editor`, or `/editor.html` on the dev server) and saved to `src/data/track.json`: dot positions plus each railroad's paths through dots and cities. Each link between neighbours in a path is one space. Railroads that share a dot can switch there. A **crossing** is a point where lines meet between dots: trains may switch there, but passing through costs no move.
- **Twin cities** (Minneapolis–St. Paul, San Francisco–Oakland) share one dot for movement, as the rules say, but stay separate cities with their own squares, destinations and payoffs. Track drawn to either twin joins that dot.
- **Fallback:** a railroad with no drawn track yet uses its city route from `railroads.ts`, with mileposts filled in along straight legs by distance. A railroad switches to its drawn track as soon as it has any.
- **Saves** record the board's signature, so changing the track discards saves made on the old layout.
- **Derived tables:** payouts come from a formula on shortest-path distance and aren't typed in by hand. The exceptions are the destination dice tables and the railroad prices, which are transcribed from the board game's charts.
- Data validation tests check that the network is connected, every city is reachable, every railroad is contiguous (including drawn track), and every table covers every roll.

## Game rules

All numbers live in `src/engine/constants.ts`.

- **Players:** you + 1–5 bots. Each starts with $20,000 and a Freight train. Roll for a home region, then roll for a home city in it, just like a destination (rerolling if it is already taken).
- **Destinations:** at the start of each trip, roll for a region (colored die odd/even + two white dice), then for a city in that region. Rolling your current region lets you pick any region. The trip pays a generated payoff based on network distance.
- **Movement:** roll two white dice and move exactly that many dots, stopping early only on arrival. Each rail link can be used once per turn. Bonus roll of the colored die on boxcars (6-6), on any doubles with an Express, or every turn with a Super Chief. When a bonus is due the colored die is rolled together with the white dice, and its moves follow straight on.
- **User fees (per trip, house rule):** each payee is charged once per trip, however many turns it takes: $1,000 to the bank if you used any bank lines; $5,000 to each player whose lines you used ($10,000 once every railroad has been sold). Fees run up over the trip and are paid on arrival, after the payoff. Trains established on a line keep the old rate while they stay on it.
- **Buying:** right after a payoff you may buy one item: a bank railroad, an Express ($4,000) or a Super Chief ($40,000). The step is skipped when you can afford nothing.
- **Secret cash:** other players' cash stays hidden until it reaches three quarters of the declare amount ($150,000 of $200,000).
- **Debt:** if you can't pay, sell railroads: either sell one straight back to the bank for half price, or auction it to the other players (minimum half price; the bank buys unsold ones at half). Out of railroads and cash means you're out.
- **Winning:** with the declare amount (default $200,000) at the start of a trip, declare for home. Reach home still holding that much after fees to win: the first to do so wins, however much the others hold. The first rival whose train lands on or passes through yours collects $50,000 and sends you to your alternate destination.

## Roadmap

0. **Foundation:** tooling, app shell, seeded RNG. _(done)_
1. **Map data:** cities, regions, railroad waypoint routes, milepost generation, validation tests, generated destination and payout tables. _(done)_
2. **Engine core:** setup, destination rolls, movement, bonus turns, fees with establishment, payouts, purchasing, turn order. _(done)_
3. **Engine endgame + bots:** debt and auctions, declaring, rover play, winning; baseline bot policy and headless sim (`pnpm sim`). _(done)_
4. **Store + 3D board:** zustand store with bot pacing and saves; map texture, track, cities, labels, camera. _(done)_
5. **Pieces + interaction:** wooden train tokens, marker discs, movement animation, route choice at junctions. _(done)_
6. **HUD + flows:** menu, color pick, setup, turn panels, buy/auction/debt sheets, log, game over, phone landscape layout. _(done)_
7. **Polish + verification:** every flow verified in the browser at phone (844×390) and desktop sizes. _(done for MVP)_
8. **Historical network + balance:** 34 historical railroads on their real main lines, junction towns, population-based destination odds, automatic label layout, clickable lines, prices and payoffs tuned with the headless sim. _(done)_
9. **Realistic map:** optional satellite-photo board (NASA Blue Marble) with region tints and readable track. _(done)_
10. **Couch multiplayer:** host/TV view and phone seats, Node server with Postgres persistence, reconnect and seat recovery, bot stand-ins, Railway deploy config. _(done; real-phone family test pending)_
11. **Playtest fixes, round 1:** buy a railroad straight from its card on the board, a route overview that frames your train and destination (tap the trip card), owned railroads drawn as thick lines in the owner's color, "railroads" used everywhere in the UI, home markers off the board, board overlays moved into the menu. _(done)_
12. **Decluttered HUD (phone and desktop):** one turn pill in place of the player strip (tap for Players), a compact action card on your decisions, a one-line status under the turn pill on other players' turns, two round buttons (menu, back to my train) with Railroads/Players/Log tiles in the menu above grouped settings (Gameplay, Display, Railroad markings) that each explain what they do, with switches in place of On/Off buttons, and the same cards on the start screen (Your player, New game, Display), thumb-sized move arrows around the train that stay with it as you pan and zoom, Skip first and the full train and railroad list while shopping, your own zoom kept between turns, a half-second pause on each finished turn before the camera moves on, larger notifications that fade after a few seconds with one summary per bot turn, 44 pt touch targets. _(done; real-iPhone test pending)_
13. **TV dashboard:** the couch TV follows the active train up close and keeps it above a bar of player tickets in turn order (trip and payout, home, cash once it's public, fees owed on arrival, railroads owned), draws bank railroads as plain gray lines under the owners' colors, marks every home with a diamond, points to the active player's destination when it's off screen (phones show the same pointer to your own destination on your turn), and can be panned and zoomed by hand, going back to the train after 5 seconds idle or at a "Follow train" button. _(done; real-TV test pending)_
14. **Full screen on phones:** a web app manifest and app icons so Add to Home Screen opens the game with no browser bars; a dismissable tip on the main menu and Join screen (Add to Home Screen steps on iPhone, whose Safari can't go full screen, and a Full screen button elsewhere); a Full screen switch in the in-game menu, always shown but dimmed where the browser doesn't support it. _(done; real-iPhone and real-Android test pending)_
15. **Card-free turns:** the action card only appears for decisions (declaring, picking a region, debt, auctions). Your trip is a top-right chip that opens to the payoff, fees due, and the map and suggested-route views. A bottom-right button rolls whatever is next, then shows the moves left and opens the move list, auto-route and the suggested route. Your dice are 3D dice thrown in from the roll button (always landing on what the engine rolled), and home and destination rolls get a big "You are going to PLAINS" reveal that updates to the city, then fades. The TV shows every player's reveals, and its bots wait for each reveal before rolling again. _(done; real-phone test pending)_
16. **Purchase mode:** buying is its own mode. The board pulls back to show the whole map above a bar of cards across the bottom, one per railroad for sale (cheapest first) plus the Express and Super Chief. Each card shows the railroad's initials, how many new cities it would add to yours, its price, a green check if it touches a railroad you already own, and a grayed "$X short" if you can't afford it. Scrolling the bar picks the card in the middle and lights its line on the map; tapping a line on the map slides the bar to its card. Arrow keys step through the cards. _(done; real-phone test pending)_
17. **Home tabs:** the start screen splits into Single player, Host (game settings and a Host game button), and Join (just the 4-letter game code); the join screen no longer shows a seat-code field before the game starts; on the TV, the host taps a player's ticket to show their seat code. _(done; real-phone test pending)_
18. **Smarter routes, bots and loading:** the suggested route (which auto-route and the bots also follow) weighs the turns a trip takes against the fees it runs up, charging each owner's fee once per trip, counting dots that still arrive this turn as free, and weighting a rival's fee above the bank's since it also pays them; bots catch a declared rival they can reach and, while declared, avoid ending a turn where a rival can catch them; a railroad sold to pay a debt can go straight to the bank at half price instead of to auction; the 3D board loads after the menu and only redraws while something moves; multiplayer updates are compressed. _(done)_
19. **Playtest fixes, round 2:** the moves counter includes the bonus die; when your own railroads go all the way but the suggested route leaves them, auto-route splits into "Auto suggested route" and "Auto my routes"; the realistic map is lighter, so track and dots stand out and the ocean, Canada and Mexico show; railroads go by their initials everywhere but the Railroads sheet; the railroad cards along the bottom of the map are gone. _(done)_
20. **Bot strategies:** each bot is secretly dealt one of seven strategies per game, with no repeats: a tycoon that saves for expensive railroads, a bargain hunter, a network builder, a monopolist that corners the lines into the same cities, and fans of the West, North and Northeast. It decides what a bot buys, how high it bids and what it sells first. `pnpm sim` plays games in parallel and reports each strategy's win rate. _(done)_
21. **Offline play:** after one online visit, a service worker keeps the whole game on the device, so it opens and plays single player with no connection. Page loads still try the network first, and Host, Join and Rejoin wait until you're back online. _(done; real-iPhone test pending)_
22. **Just phones:** a game can be hosted without a TV, with the lobby on the first player's phone. _(done; real-phone test pending)_
23. **Later:** TV screens for big moments (auctions, purchases, payouts), terrain relief shading, smarter bots, sound, undo for misclicks, a real-device touch pass, LAN-only mode without internet, rematch with the same seats.

## Originality

This game is meant to be a 1-to-1 faithful implementation of the Rail Baron/Boxcars, the board game. While the board game is intellectual property, it is both not available in a digital version, and I also own the board game in real life. This is only ever going to be used by me, and I am never going to make money on this. It is more a passion project born out of the love of my favorite game that no one will ever play with me in real life.
