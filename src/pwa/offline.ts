export const PAGE_TIMEOUT_MS = 3000;
export const CACHE_PREFIX = "highball-";

export type Handling = "page" | "file" | "network";

const SERVER_PATHS = /^\/(api\/|ws$|healthz$)/;

export function classify(
  req: { method: string; mode: string; url: string },
  origin: string,
  files: ReadonlySet<string>,
): Handling {
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== origin) return "network";
  const path = url.pathname;
  if (SERVER_PATHS.test(path)) return "network";
  // Same rule as the server's app-shell fallback: a dot means a real file.
  if (req.mode === "navigate" && !path.split("/").pop()?.includes("."))
    return "page";
  // Any /assets/ file: a page from the previous build asks for its old names.
  return files.has(path) || path.startsWith("/assets/") ? "file" : "network";
}

export async function loadPage(opts: {
  network: () => Promise<Response>;
  saved: () => Promise<Response | undefined>;
  timeoutMs?: number;
}): Promise<Response> {
  const { network, timeoutMs = PAGE_TIMEOUT_MS } = opts;
  const saved = () => opts.saved().catch(() => undefined);

  const fromNetwork = network().then(
    async (res) => (res.status < 500 ? res : ((await saved()) ?? res)),
    async (err: unknown) => {
      const page = await saved();
      if (page) return page;
      throw err;
    },
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Never settles if nothing is saved, leaving the network to answer.
  const fromStorage = new Promise<Response>((resolve) => {
    timer = setTimeout(() => {
      void saved().then((page) => page && resolve(page));
    }, timeoutMs);
  });
  return Promise.race([fromNetwork, fromStorage]).finally(() =>
    clearTimeout(timer),
  );
}

// `keys` is oldest first, as caches.keys() returns them.
export function staleCaches(
  keys: readonly string[],
  current: string,
): string[] {
  const own = keys.filter((key) => key.startsWith(CACHE_PREFIX));
  // Keeps the build before this one, for pages still open on it, and any newer.
  return own.slice(0, Math.max(0, own.indexOf(current) - 1));
}
