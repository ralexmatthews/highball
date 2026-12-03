import { describe, expect, it } from "vitest";
import { EMPTY_TRACK, formatTrack, type TrackData } from "../data/track.ts";
import {
  addDot,
  allLinks,
  connectCrossing,
  extendPath,
  finishPath,
  insertDot,
  moveDot,
  openCrossings,
  pieceCount,
  pieces,
  tidyTrack,
  removeDot,
  removeLink,
  crossedDots,
  startAt,
  strayDots,
} from "./trackOps.ts";

function draw(t: TrackData, railroad: string, refs: (string | number)[]) {
  let [s, path] = startAt(t, railroad, refs[0]!);
  for (const r of refs.slice(1)) s = extendPath(s, railroad, path, r);
  return finishPath(s, railroad);
}

describe("trackOps", () => {
  it("adds dots with fresh ids and rounded coordinates", () => {
    const [a, id1] = addDot(EMPTY_TRACK, 10.123, 20.987, "dot");
    const [b, id2] = addDot(a, 1, 2, "crossing");
    expect(id1).toBe(1);
    expect(id2).toBe(2);
    expect(b.dots[0]).toEqual({ id: 1, x: 10.1, y: 21, kind: "dot" });
    expect(EMPTY_TRACK.dots).toHaveLength(0);
  });

  it("draws a path of links and drops a path with one node", () => {
    const t = draw(EMPTY_TRACK, "prr", ["Chicago", 1, 2, "St. Louis"]);
    expect(t.railroads.prr).toEqual([["Chicago", 1, 2, "St. Louis"]]);
    expect(allLinks(t)).toHaveLength(3);
    const lone = draw(t, "prr", ["Boston"]);
    expect(lone.railroads.prr).toHaveLength(1);
  });

  it("ignores clicking the same node twice in a row", () => {
    const t = draw(EMPTY_TRACK, "ic", ["Chicago", 1, 1, "Memphis"]);
    expect(t.railroads.ic).toEqual([["Chicago", 1, "Memphis"]]);
  });

  it("resumes a path from either end", () => {
    let t = draw(EMPTY_TRACK, "ic", ["Chicago", 1]);
    let [s, path] = startAt(t, "ic", 1);
    expect(path).toBe(0);
    s = extendPath(s, "ic", path, "Memphis");
    expect(s.railroads.ic).toEqual([["Chicago", 1, "Memphis"]]);
    [t, path] = startAt(s, "ic", "Chicago");
    t = extendPath(t, "ic", path, "Milwaukee");
    expect(t.railroads.ic).toEqual([["Memphis", 1, "Chicago", "Milwaukee"]]);
  });

  it("removes a dot and closes the line around it", () => {
    let t = draw(EMPTY_TRACK, "prr", ["Chicago", 1, 2, "St. Louis"]);
    t = draw(t, "ic", [2, "Memphis"]);
    t = removeDot(t, 2);
    expect(t.railroads.prr).toEqual([["Chicago", 1, "St. Louis"]]);
    expect(t.railroads.ic).toEqual([]);
  });

  it("splits a path when a link is cut", () => {
    let t = draw(EMPTY_TRACK, "prr", ["Chicago", 1, 2, 3, "St. Louis"]);
    t = removeLink(t, "prr", 0, 1);
    expect(t.railroads.prr).toEqual([
      ["Chicago", 1],
      [2, 3, "St. Louis"],
    ]);
    t = removeLink(t, "prr", 0, 0);
    expect(t.railroads.prr).toEqual([[2, 3, "St. Louis"]]);
  });

  it("inserts a dot into every railroad sharing a link", () => {
    let t = draw(EMPTY_TRACK, "prr", ["Chicago", "St. Louis"]);
    t = draw(t, "nyc", ["St. Louis", "Chicago", "Detroit"]);
    const [s, id] = insertDot(t, "Chicago", "St. Louis", 5, 5, "dot");
    expect(s.railroads.prr).toEqual([["Chicago", id, "St. Louis"]]);
    expect(s.railroads.nyc).toEqual([["St. Louis", id, "Chicago", "Detroit"]]);
  });

  it("moves dots and finds strays", () => {
    let [t] = addDot(EMPTY_TRACK, 0, 0, "dot");
    [t] = addDot(t, 1, 1, "dot");
    t = draw(t, "prr", ["Chicago", 1]);
    t = moveDot(t, 1, 3.33, 4);
    expect(t.dots[0]).toMatchObject({ x: 3.3, y: 4 });
    expect(strayDots(t)).toEqual([2]);
  });

  it("counts separate pieces of a railroad", () => {
    expect(pieceCount(EMPTY_TRACK, "prr")).toBe(0);
    let t = draw(EMPTY_TRACK, "prr", ["Chicago", 1, "St. Louis"]);
    expect(pieceCount(t, "prr")).toBe(1);
    t = draw(t, "prr", ["Boston", 2]);
    expect(pieceCount(t, "prr")).toBe(2);
    t = draw(t, "prr", [2, 1]);
    expect(pieceCount(t, "prr")).toBe(1);
  });

  it("ignores and tidies away paths with a single node", () => {
    let t = draw(EMPTY_TRACK, "up", ["Omaha", 1, "Denver"]);
    t = {
      ...t,
      railroads: { up: [...t.railroads.up!, ["El Paso"]], wp: [["Reno"]] },
    };
    expect(pieceCount(t, "up")).toBe(1);
    expect(pieces(t, "up")[0]).toContain("Denver");
    expect(tidyTrack(t).railroads).toEqual({ up: [["Omaha", 1, "Denver"]] });
    expect(JSON.parse(formatTrack(t)).railroads).toEqual({
      up: [["Omaha", 1, "Denver"]],
    });
  });

  it("formats as parseable JSON with one path per line", () => {
    let [t] = addDot(EMPTY_TRACK, 1, 2, "dot");
    t = draw(t, "prr", ["Chicago", 1]);
    const text = formatTrack(t);
    expect(JSON.parse(text)).toEqual(t);
    expect(text).toContain('      ["Chicago",1]');
    expect(JSON.parse(formatTrack(EMPTY_TRACK))).toEqual(EMPTY_TRACK);
  });

  describe("crossings", () => {
    // Two lines forming an X between four dots, plus a city-free pos lookup.
    let base: TrackData = EMPTY_TRACK;
    for (const [x, y] of [
      [0, 0],
      [10, 10],
      [0, 10],
      [10, 0],
    ] as const)
      [base] = addDot(base, x, y, "dot");
    base = draw(base, "a", [1, 2]);
    base = draw(base, "b", [3, 4]);
    const pos = (t: TrackData) => (ref: string | number) => {
      const d = t.dots.find((q) => q.id === ref);
      return d ? ([d.x, d.y] as [number, number]) : null;
    };

    it("finds lines that cross without a shared node", () => {
      const open = openCrossings(base, pos(base));
      expect(open).toHaveLength(1);
      expect(open[0]).toMatchObject({ x: 5, y: 5 });
      // Touching at an end isn't a crossing.
      const touching = draw(base, "c", [2, 4]);
      expect(openCrossings(touching, pos(touching))).toHaveLength(1);
    });

    it("connects them through one new crossing node", () => {
      const [t, id] = connectCrossing(base, openCrossings(base, pos(base))[0]!);
      expect(t.dots.find((d) => d.id === id)).toMatchObject({
        x: 5,
        y: 5,
        kind: "crossing",
      });
      expect(t.railroads.a).toEqual([[1, id, 2]]);
      expect(t.railroads.b).toEqual([[3, id, 4]]);
      expect(openCrossings(t, pos(t))).toHaveLength(0);
    });

    it("lists dots where railroads meet without sharing track", () => {
      let t = draw(base, "c", [2, 4]);
      expect(crossedDots(t)).toEqual([2, 4]);
      // d shares a's track into dot 1, so dot 1 isn't a crossing.
      t = draw(t, "d", [1, 2]);
      expect(crossedDots(t)).toEqual([2, 4]);
      t = {
        ...t,
        dots: t.dots.map((d) => (d.id === 2 ? { ...d, kind: "crossing" } : d)),
      };
      expect(crossedDots(t)).toEqual([4]);
    });
  });
});
