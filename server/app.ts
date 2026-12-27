import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import * as v from "valibot";
import { DECLARE_OPTIONS } from "../src/engine/index.ts";
import { isRoomCode, normalizeRoomCode } from "../src/net/codes.ts";
import type { CreateRoomRequest } from "../src/net/protocol.ts";
import { ManagerUnavailableError, type RoomManager } from "./rooms.ts";

const MAX_BODY_BYTES = 4096;

const CreateRoomSchema = v.strictObject({
  tv: v.optional(v.boolean()),
  declareAmount: v.optional(v.picklist(DECLARE_OPTIONS)),
  speed: v.optional(v.picklist(["normal", "fast"])),
  mapStyle: v.optional(v.picklist(["classic", "realistic"])),
});
true satisfies v.InferOutput<typeof CreateRoomSchema> extends CreateRoomRequest
  ? true
  : false;

export interface AppDeps {
  manager: RoomManager;
  // Built client to serve; null (or missing index.html) serves the API only.
  distDir: string | null;
}

export function createApp(deps: AppDeps): Hono {
  const { manager } = deps;
  const app = new Hono();

  app.get("/healthz", (c) => c.text("ok"));

  app.post("/api/rooms", async (c) => {
    if (manager.shuttingDown)
      return c.json({ error: "Server is restarting" }, 503);
    const text = await c.req.text();
    if (text.length > MAX_BODY_BYTES)
      return c.json({ error: "Body too large" }, 413);
    let body: unknown;
    try {
      body = text.trim() === "" ? {} : JSON.parse(text);
    } catch {
      return c.json({ error: "Body must be JSON" }, 400);
    }
    const parsed = v.safeParse(CreateRoomSchema, body);
    if (!parsed.success)
      return c.json(
        { error: parsed.issues[0]?.message ?? "Invalid request" },
        400,
      );
    try {
      return c.json(await manager.create(parsed.output));
    } catch (err) {
      if (err instanceof ManagerUnavailableError)
        return c.json({ error: "Server is restarting" }, 503);
      console.error("Create room failed", err);
      return c.json({ error: "Couldn't create a room" }, 500);
    }
  });

  app.get("/api/rooms/:code", async (c) => {
    const code = normalizeRoomCode(c.req.param("code"));
    if (!isRoomCode(code)) return c.json({ error: "No such room" }, 404);
    try {
      const info = await manager.info(code);
      return info ? c.json(info) : c.json({ error: "No such room" }, 404);
    } catch (err) {
      console.error(`Room info ${code} failed`, err);
      return c.json({ error: "Couldn't load the room" }, 503);
    }
  });

  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

  const dist = deps.distDir;
  if (dist !== null && existsSync(join(dist, "index.html"))) {
    const indexFile = join(dist, "index.html");
    app.use("*", async (c, next) => {
      await next();
      if (c.req.method !== "GET" || c.res.status !== 200) return;
      if (c.req.path.startsWith("/assets/"))
        c.header("Cache-Control", "public, max-age=31536000, immutable");
      else if (
        c.req.path === "/sw.js" ||
        c.res.headers.get("Content-Type")?.startsWith("text/html")
      )
        c.header("Cache-Control", "no-cache");
    });
    app.use("*", serveStatic({ root: dist }));
    // Client-side routes like /r/ABCD get the app shell; missing files stay 404.
    app.get("*", async (c) => {
      const last = c.req.path.split("/").pop() ?? "";
      if (last.includes(".")) return c.text("Not found", 404);
      return c.html(await readFile(indexFile, "utf8"));
    });
  }

  return app;
}
