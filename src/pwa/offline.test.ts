import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { classify, loadPage, staleCaches } from "./offline.ts";

const ORIGIN = "https://game.test";
const FILES = new Set(["/favicon.svg"]);

describe("classify", () => {
  it.each([
    ["GET", "navigate", "/", "page"],
    ["GET", "navigate", "/r/ABCD", "page"],
    ["GET", "navigate", "/tv/ABCD", "page"],
    ["GET", "navigate", "/editor.html", "network"],
    ["GET", "navigate", "/api/rooms/ABCD", "network"],
    ["GET", "navigate", "/healthz", "network"],
    ["GET", "no-cors", "/favicon.svg", "file"],
    ["GET", "no-cors", "/assets/old-123.js", "file"],
    ["GET", "cors", "/assets/index-456.js", "file"],
    ["GET", "cors", "/api/rooms/ABCD", "network"],
    ["GET", "cors", "/ws", "network"],
    ["GET", "cors", "/unknown.png", "network"],
    ["POST", "cors", "/api/rooms", "network"],
    ["GET", "no-cors", "https://other.test/favicon.svg", "network"],
  ])("%s %s %s -> %s", (method, mode, path, expected) => {
    const url = new URL(path, ORIGIN).href;
    expect(classify({ method, mode, url }, ORIGIN, FILES)).toBe(expected);
  });
});

describe("loadPage", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const saved = () => Promise.resolve(new Response("old"));
  const nothingSaved = () => Promise.resolve(undefined);
  const answer = (status: number, body = "new") =>
    Promise.resolve(new Response(body, { status }));
  const offline = () => Promise.reject(new TypeError("offline"));
  const later = (ms: number) =>
    new Promise<Response>((resolve) =>
      setTimeout(() => resolve(new Response("new")), ms),
    );
  const text = async (page: Promise<Response>) => (await page).text();

  it("prefers the network", async () => {
    const page = loadPage({ network: () => answer(200), saved });
    expect(await text(page)).toBe("new");
  });

  it("uses the saved page when the network fails", async () => {
    const page = loadPage({ network: offline, saved });
    expect(await text(page)).toBe("old");
  });

  it("uses the saved page on a 502", async () => {
    const page = loadPage({ network: () => answer(502), saved });
    expect(await text(page)).toBe("old");
  });

  it("returns the server error when nothing is saved", async () => {
    const page = loadPage({
      network: () => answer(502),
      saved: nothingSaved,
    });
    expect((await page).status).toBe(502);
  });

  it("passes a 404 through", async () => {
    const page = loadPage({ network: () => answer(404), saved });
    expect((await page).status).toBe(404);
  });

  it("uses the saved page after 3 seconds of silence", async () => {
    let fail: ((err: Error) => void) | undefined;
    const network = () =>
      new Promise<Response>((_, reject) => {
        fail = reject;
      });
    const settled = vi.fn<() => void>();
    const page = loadPage({ network, saved });
    void page.then(settled);

    await vi.advanceTimersByTimeAsync(2999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalled();
    expect(await text(page)).toBe("old");

    // Vitest fails the run if this goes unhandled.
    fail?.(new TypeError("too late"));
    await vi.advanceTimersByTimeAsync(0);
  });

  it("keeps waiting when nothing is saved", async () => {
    const page = loadPage({
      network: () => later(5000),
      saved: nothingSaved,
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await text(page)).toBe("new");
  });

  it("rejects when the network fails and nothing is saved", async () => {
    const page = loadPage({ network: offline, saved: nothingSaved });
    await expect(page).rejects.toThrow("offline");
  });

  it("treats unreadable storage as nothing saved", async () => {
    const page = loadPage({
      network: () => later(5000),
      saved: () => Promise.reject(new Error("storage refused")),
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await text(page)).toBe("new");
  });
});

describe("staleCaches", () => {
  it("keeps the current and previous builds, ignoring other caches", () => {
    expect(
      staleCaches(
        ["highball-a", "other", "highball-b", "highball-c"],
        "highball-c",
      ),
    ).toEqual(["highball-a"]);
  });

  it("leaves newer builds alone", () => {
    expect(
      staleCaches(["highball-a", "highball-b", "highball-c"], "highball-b"),
    ).toEqual([]);
  });

  it("deletes nothing when the current build has no cache", () => {
    expect(staleCaches(["highball-a", "highball-b"], "highball-c")).toEqual([]);
  });

  it("keeps the only build", () => {
    expect(staleCaches(["highball-a"], "highball-a")).toEqual([]);
  });
});
