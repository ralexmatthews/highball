import { describe, expect, it, vi } from "vitest";
import { navigate, parseRoute, routePath } from "./route.ts";

describe("parseRoute", () => {
  it("reads seat and tv routes, normalizing the code", () => {
    expect(parseRoute("/r/abcd")).toEqual({ kind: "seat", code: "ABCD" });
    expect(parseRoute("/R/ab-cd/")).toEqual({ kind: "seat", code: "ABCD" });
    expect(parseRoute("/tv/WXYZ")).toEqual({ kind: "tv", code: "WXYZ" });
  });

  it("falls back to local for anything else", () => {
    for (const p of [
      "/",
      "",
      "/r",
      "/r/",
      "/r/ABC",
      "/r/ABIO",
      "/tv/ABCDE",
      "/x/ABCD",
      "/r/ABCD/x",
      "/r/%E0%A4%A",
    ])
      expect(parseRoute(p)).toEqual({ kind: "local" });
  });

  it("round-trips with routePath", () => {
    for (const r of [
      { kind: "local" },
      { kind: "seat", code: "ABCD" },
      { kind: "tv", code: "QRST" },
    ] as const)
      expect(parseRoute(routePath(r))).toEqual(r);
  });
});

describe("navigate", () => {
  it("pushes a new path", () => {
    const history = {
      pushState: vi.fn<History["pushState"]>(),
      replaceState: vi.fn<History["replaceState"]>(),
    };
    navigate({ kind: "seat", code: "ABCD" }, { history, pathname: "/" });
    expect(history.pushState).toHaveBeenCalledWith(null, "", "/r/ABCD");
  });

  it("replaces when asked and skips the current path", () => {
    const history = {
      pushState: vi.fn<History["pushState"]>(),
      replaceState: vi.fn<History["replaceState"]>(),
    };
    navigate(
      { kind: "tv", code: "ABCD" },
      { history, pathname: "/r/ABCD", replace: true },
    );
    expect(history.replaceState).toHaveBeenCalledWith(null, "", "/tv/ABCD");
    navigate({ kind: "local" }, { history, pathname: "/" });
    expect(history.pushState).not.toHaveBeenCalled();
  });
});
