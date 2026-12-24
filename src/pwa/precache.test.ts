import { describe, expect, it } from "vitest";
import { precacheList } from "./precache.ts";

describe("precacheList", () => {
  it("lists the app's files as sorted URL paths", () => {
    expect(
      precacheList(
        [
          "index.html",
          "build-id.txt",
          "sw.js",
          "assets/b.js",
          "assets/b.js.map",
          "assets/a.css",
        ],
        ["favicon.svg", "icons/icon-192.png"],
      ),
    ).toEqual([
      "/",
      "/assets/a.css",
      "/assets/b.js",
      "/favicon.svg",
      "/icons/icon-192.png",
    ]);
  });
});
