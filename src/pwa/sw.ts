import { CACHE_PREFIX, classify, loadPage, staleCaches } from "./offline.ts";

declare const self: ServiceWorkerGlobalScope;
// Filled in by scripts/serviceWorker.ts.
declare const __SW_BUILD_ID__: string;
declare const __SW_FILES__: readonly string[];

const CACHE = CACHE_PREFIX + __SW_BUILD_ID__;
const FILES = __SW_FILES__;
const FILE_SET = new Set(FILES);

async function install(): Promise<void> {
  const cache = await caches.open(CACHE);
  try {
    await cache.addAll(
      FILES.map((file) =>
        // Other names don't change between builds, so revalidate them.
        file.startsWith("/assets/")
          ? file
          : new Request(file, { cache: "no-cache" }),
      ),
    );
  } catch (err) {
    // An empty cache would pass for the previous build in staleCaches.
    await caches.delete(CACHE);
    throw err;
  }
  await self.skipWaiting();
}

async function activate(): Promise<void> {
  const stale = staleCaches(await caches.keys(), CACHE);
  await Promise.all(stale.map((key) => caches.delete(key)));
  await self.clients.claim();
}

function fromCurrent(request: Request | string): Promise<Response | undefined> {
  return caches.match(request, { cacheName: CACHE, ignoreVary: true });
}

async function loadFile(request: Request): Promise<Response> {
  try {
    const saved =
      (await fromCurrent(request)) ??
      (await caches.match(request, { ignoreVary: true }));
    if (saved) return saved;
  } catch {
    // Storage is unreadable; use the network.
  }
  return fetch(request);
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const handling = classify(request, self.location.origin, FILE_SET);
  if (handling === "page")
    event.respondWith(
      loadPage({
        network: () => fetch(request),
        saved: () => fromCurrent("/"),
      }),
    );
  else if (handling === "file") event.respondWith(loadFile(request));
});
