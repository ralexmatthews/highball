import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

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

export default defineConfig({
  plugins: [react(), trackEditor()],
  build: {
    // three.js alone is ~700 kB; a single-page game doesn't benefit from splitting it.
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
