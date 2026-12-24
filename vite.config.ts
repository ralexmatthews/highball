import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { serviceWorker } from "./scripts/serviceWorker.ts";

const TRACK_FILE = fileURLToPath(
  new URL("./src/data/track.json", import.meta.url),
);

// Dev-only endpoint the track editor (editor.html) loads from and saves to.
function trackEditor(): Plugin {
  return {
    name: "track-editor",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__track", (req, res) => {
        void (async () => {
          try {
            if (req.method === "GET") {
              res.setHeader("Content-Type", "application/json");
              res.end(await readFile(TRACK_FILE, "utf8"));
            } else if (req.method === "PUT") {
              let body = "";
              for await (const chunk of req) body += String(chunk);
              JSON.parse(body);
              await writeFile(TRACK_FILE, body);
              res.end("ok");
            } else {
              res.statusCode = 405;
              res.end();
            }
          } catch (err) {
            res.statusCode = 500;
            res.end(String(err));
          }
        })();
      });
    },
  };
}

let clientBuildId = "dev";

// Identifies the deployed client so it can tell when the server has been redeployed.
// Exposed as __BUILD_ID__ and written to dist/build-id.txt for the server.
function buildId(): Plugin {
  return {
    name: "build-id",
    config(_, { command }) {
      const sha = process.env.RAILWAY_GIT_COMMIT_SHA;
      if (command === "build")
        clientBuildId = sha ? sha.slice(0, 7) : `dev-${Date.now()}`;
      return { define: { __BUILD_ID__: JSON.stringify(clientBuildId) } };
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "build-id.txt",
        source: clientBuildId,
      });
    },
  };
}

const MP_SERVER = `http://127.0.0.1:${process.env.MP_SERVER_PORT ?? 8787}`;

export default defineConfig({
  plugins: [
    react(),
    trackEditor(),
    buildId(),
    serviceWorker(() => clientBuildId),
  ],
  server: {
    // The multiplayer server (pnpm dev:server); harmless when it isn't running.
    proxy: {
      "/api": { target: MP_SERVER },
      "/ws": { target: MP_SERVER, ws: true },
    },
  },
  build: {
    // three.js alone is ~700 kB; a single-page game doesn't benefit from splitting it.
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ["src/**/*.test.ts", "server/**/*.test.ts"],
    environment: "node",
  },
});
