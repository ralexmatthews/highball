import { readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "vite";
import { precacheList } from "../src/pwa/precache.ts";

const WORKER = fileURLToPath(new URL("../src/pwa/sw.ts", import.meta.url));

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)));
}

async function bundleWorker(
  buildId: string,
  files: readonly string[],
): Promise<string> {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: "warn",
    define: {
      __SW_BUILD_ID__: JSON.stringify(buildId),
      __SW_FILES__: JSON.stringify(files),
    },
    build: {
      write: false,
      rollupOptions: {
        input: WORKER,
        output: { format: "iife", entryFileNames: "sw.js" },
      },
    },
  });
  const [output] = Array.isArray(result) ? result : [result];
  const chunk = output && "output" in output ? output.output[0] : undefined;
  if (!chunk) throw new Error("The service worker build produced no output");
  return chunk.code;
}

// Emits sw.js, which stores every built and public file for offline play.
export function serviceWorker(buildId: () => string): Plugin {
  let publicDir = "";
  return {
    name: "service-worker",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: "post",
      async handler(_, bundle) {
        const files = precacheList(
          Object.keys(bundle),
          await listFiles(publicDir),
        );
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: await bundleWorker(buildId(), files),
        });
      },
    },
  };
}
