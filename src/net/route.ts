import { isRoomCode, normalizeRoomCode } from "./codes.ts";

// Where the URL puts this device: `/` single-player, `/r/CODE` a player, `/tv/CODE` the host/TV.
export type NetRoute =
  | { kind: "local" }
  | { kind: "seat"; code: string }
  | { kind: "tv"; code: string };

export type HistoryLike = Pick<History, "pushState" | "replaceState">;

export function parseRoute(pathname: string): NetRoute {
  const m = /^\/(r|tv)\/([^/]+)\/?$/i.exec(pathname);
  if (!m?.[1] || !m[2]) return { kind: "local" };
  let raw = m[2];
  try {
    raw = decodeURIComponent(raw);
  } catch {
    return { kind: "local" };
  }
  const code = normalizeRoomCode(raw);
  if (!isRoomCode(code)) return { kind: "local" };
  return m[1].toLowerCase() === "r"
    ? { kind: "seat", code }
    : { kind: "tv", code };
}

export function routePath(route: NetRoute): string {
  switch (route.kind) {
    case "local":
      return "/";
    case "seat":
      return `/r/${route.code}`;
    case "tv":
      return `/tv/${route.code}`;
  }
}

export function sameRoute(a: NetRoute, b: NetRoute): boolean {
  return routePath(a) === routePath(b);
}

// Puts the route in the address bar unless it's already there.
export function navigate(
  route: NetRoute,
  opts: {
    history?: HistoryLike | null;
    pathname?: string;
    replace?: boolean;
  } = {},
): void {
  const history =
    opts.history ?? (typeof window === "undefined" ? null : window.history);
  if (!history) return;
  const current =
    opts.pathname ??
    (typeof location === "undefined" ? undefined : location.pathname);
  const path = routePath(route);
  if (current === path) return;
  try {
    if (opts.replace) history.replaceState(null, "", path);
    else history.pushState(null, "", path);
  } catch {
    // Sandboxed frames can refuse history changes.
  }
}
