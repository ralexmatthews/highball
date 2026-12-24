# Multiplayer: local dev and deploy

The multiplayer server (`server/index.ts`) serves the built client from `dist/`, the `/api` and `/ws` endpoints, and `/healthz`. Rooms live in the server's memory and are saved to Postgres (`DATABASE_URL`), so a restart or deploy only drops sockets and clients reconnect.

## Local multiplayer

```sh
docker compose up -d   # Postgres 17 on localhost:54329 (user/password/db: highball)
export DATABASE_URL=postgres://highball:highball@localhost:54329/highball
pnpm dev:mp            # server on :8787 + Vite on :5180, output prefixed [server] / [web]
```

- Open `http://<LAN-IP>:5180` on phones on the same Wi-Fi. Vite prints the Network URLs on start (pick the `en0` one on a Mac).
- Vite proxies `/api` and `/ws` to the server, so phones only need port 5180. `PORT` moves the server; the proxy follows it.
- Without `DATABASE_URL` the server keeps rooms in memory only.
- Vite refuses to start a second dev server for the project. To run `dev:mp` alongside `pnpm dev`, use `pnpm dev:mp --bypass-lock` (extra args go to Vite). The `mp` entry in `.claude/launch.json` already does this.
- `docker compose down` stops Postgres and keeps the data; `docker compose down -v` also deletes it.

## Offline mode

A service worker stores the game for offline play. Browsers only allow one over HTTPS or on localhost, so a phone on `http://<LAN-IP>` doesn't get it. It is only registered in production builds.

On iPhone the home screen app has its own storage, separate from Safari. Open it from its icon once while online before relying on it offline.

To test it:

1. `pnpm build`, then `pnpm start`.
2. Open `http://localhost:8787`.
3. Stop the server and reload. The game should still open.

Afterwards, clear the site data for `localhost:8787` so the worker and its stored files don't linger.

## Postgres store tests

The Postgres tests are skipped unless `TEST_DATABASE_URL` is set, so `pnpm check` needs no Docker.

```sh
docker compose up -d
TEST_DATABASE_URL=postgres://highball:highball@localhost:54329/highball pnpm vitest run server/store
```

Each run makes its own schema (`rooms_test_<pid>_<time>`) and drops it afterwards, so the tests never touch real rooms.

## Railway

One-time setup:

1. New project, then **Deploy from GitHub repo** and pick this repo.
2. In the project, **+ New, then Database, then PostgreSQL**.
3. On the app service, **Variables**: add `TRUST_PROXY=1` so the server sees each phone's IP behind Railway's proxy (the wrong-code rate limit is per IP), and `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`. This is the private-network URL, which needs no SSL. To force SSL elsewhere, add `?sslmode=require` to the URL or set `PGSSLMODE`.
4. **Settings**:
   - Build command `NODE_ENV=development pnpm install --frozen-lockfile && pnpm build`. Start command `node server/index.ts`.
   - Healthcheck path `/healthz`, timeout 120 s. The server connects to Postgres before it listens and retries for about 15 s.
   - Restart policy: on failure, 10 retries.
   - Replicas: **1**. Rooms live in one process, so two replicas would split games.
   - **Serverless / App Sleeping off.** Sleeping drops every open game.
   - Overlap 0 s and draining 20 s, so the old instance gets SIGTERM and time to save rooms before the new one takes over.
   - Networking: **Generate Domain** for a public URL.
5. Optional: set `RAILPACK_NODE_VERSION=24` to pin Node. Otherwise Railpack follows `engines.node` (`>=24`).

`railway.toml` records the same settings: Railpack builder, the build command (its `NODE_ENV` prefix keeps devDependencies such as tsc and vite even if `NODE_ENV=production` leaks into the build), start command `node server/index.ts`, healthcheck, restart policy, 1 replica, overlap and draining, sleep off. Railway's docs (Dec 2026) mark config-as-code as deprecated: new services can't opt into it, and existing services stop reading it on 2027-01-01. Set everything above in the dashboard as well, and treat the dashboard as the source of truth. The replacement is Infrastructure as Code (`.railway/railway.ts`), which needs the `railway` npm package.

The build sets `__BUILD_ID__` in the client and writes `dist/build-id.txt` from `RAILWAY_GIT_COMMIT_SHA` (short form). Builds without it use `dev-<timestamp>`, and the dev server uses `dev`. The server reads that file and reports it to clients, so they can reload after a deploy.

## Before game night

- Don't deploy changes to the track, board or cities during a game. Saved games refer to edges and cities by id, and the rev-guarded saves can't repair a board that changed underneath them.
- Any other deploy is fine mid-game: clients reconnect on their own and reload onto the new build.
- Check that `/healthz` on the public URL returns `ok`, and that the service shows **1 replica** with sleeping **off**.
- Make a test room from a phone on mobile data, not Wi-Fi, to confirm the public URL works.
