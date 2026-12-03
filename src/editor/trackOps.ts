import type { DotKind, NodeRef, TrackData } from "../data/track.ts";

// Pure edits on TrackData. Each returns a new object and never mutates its input.

export interface LinkRef {
  railroad: string;
  path: number;
  link: number; // between path[link] and path[link + 1]
  a: NodeRef;
  b: NodeRef;
}

export function allLinks(t: TrackData): LinkRef[] {
  const out: LinkRef[] = [];
  for (const [railroad, paths] of Object.entries(t.railroads)) {
    paths.forEach((p, path) => {
      for (let link = 0; link + 1 < p.length; link++) {
        const a = p[link];
        const b = p[link + 1];
        if (a !== undefined && b !== undefined)
          out.push({ railroad, path, link, a, b });
      }
    });
  }
  return out;
}

function nextDotId(t: TrackData): number {
  return t.dots.reduce((m, d) => Math.max(m, d.id), 0) + 1;
}

const round = (v: number) => Math.round(v * 10) / 10;

function withPaths(
  t: TrackData,
  railroad: string,
  paths: NodeRef[][],
): TrackData {
  return { ...t, railroads: { ...t.railroads, [railroad]: paths } };
}

// Drops repeated neighbours and paths too short to hold a link.
function tidy(paths: NodeRef[][], keep?: number): NodeRef[][] {
  return paths
    .map((p) => p.filter((r, i) => i === 0 || r !== p[i - 1]))
    .filter((p, i) => p.length >= 2 || i === keep);
}

export function addDot(
  t: TrackData,
  x: number,
  y: number,
  kind: DotKind,
): [TrackData, number] {
  const id = nextDotId(t);
  return [
    { ...t, dots: [...t.dots, { id, x: round(x), y: round(y), kind }] },
    id,
  ];
}

export function moveDot(
  t: TrackData,
  id: number,
  x: number,
  y: number,
): TrackData {
  return {
    ...t,
    dots: t.dots.map((d) =>
      d.id === id ? { ...d, x: round(x), y: round(y) } : d,
    ),
  };
}

export function setDotKind(t: TrackData, id: number, kind: DotKind): TrackData {
  return {
    ...t,
    dots: t.dots.map((d) => (d.id === id ? { ...d, kind } : d)),
  };
}

// Removes a dot; lines through it close up around the gap.
export function removeDot(t: TrackData, id: number): TrackData {
  const railroads: TrackData["railroads"] = {};
  for (const [r, paths] of Object.entries(t.railroads))
    railroads[r] = tidy(paths.map((p) => p.filter((ref) => ref !== id)));
  return { dots: t.dots.filter((d) => d.id !== id), railroads };
}

// Where a new click on `ref` should draw: resume a path that ends there (flipping it if it starts
// there), or start a new one. Returns the path index being drawn.
export function startAt(
  t: TrackData,
  railroad: string,
  ref: NodeRef,
): [TrackData, number] {
  const paths = t.railroads[railroad] ?? [];
  const end = paths.findIndex((p) => p[p.length - 1] === ref);
  if (end >= 0) return [t, end];
  const start = paths.findIndex((p) => p[0] === ref);
  if (start >= 0) {
    const flipped = paths.map((p, i) => (i === start ? [...p].reverse() : p));
    return [withPaths(t, railroad, flipped), start];
  }
  return [withPaths(t, railroad, [...paths, [ref]]), paths.length];
}

export function extendPath(
  t: TrackData,
  railroad: string,
  path: number,
  ref: NodeRef,
): TrackData {
  const paths = t.railroads[railroad] ?? [];
  const p = paths[path];
  if (!p || p[p.length - 1] === ref) return t;
  return withPaths(
    t,
    railroad,
    paths.map((q, i) => (i === path ? [...q, ref] : q)),
  );
}

// Ends drawing: forgets a path that never got a second node.
export function finishPath(t: TrackData, railroad: string): TrackData {
  const paths = t.railroads[railroad];
  return paths ? withPaths(t, railroad, tidy(paths)) : t;
}

// Cuts one link out of a railroad, splitting its path in two.
export function removeLink(
  t: TrackData,
  railroad: string,
  path: number,
  link: number,
): TrackData {
  const paths = t.railroads[railroad] ?? [];
  const p = paths[path];
  if (!p) return t;
  const parts = [p.slice(0, link + 1), p.slice(link + 1)];
  return withPaths(
    t,
    railroad,
    tidy([...paths.slice(0, path), ...parts, ...paths.slice(path + 1)]),
  );
}

// Puts a new dot in the middle of a link. Every railroad running that same link gets it, so shared
// track stays shared.
export function insertDot(
  t: TrackData,
  a: NodeRef,
  b: NodeRef,
  x: number,
  y: number,
  kind: DotKind,
): [TrackData, number] {
  const [withDot, id] = addDot(t, x, y, kind);
  return [spliceIntoLink(withDot, a, b, id), id];
}

// Puts an existing node between a and b wherever any railroad runs that link.
function spliceIntoLink(
  t: TrackData,
  a: NodeRef,
  b: NodeRef,
  id: NodeRef,
): TrackData {
  const railroads: TrackData["railroads"] = {};
  for (const [r, paths] of Object.entries(t.railroads)) {
    railroads[r] = paths.map((p) => {
      const out: NodeRef[] = [];
      p.forEach((ref, i) => {
        out.push(ref);
        const next = p[i + 1];
        if ((ref === a && next === b) || (ref === b && next === a))
          out.push(id);
      });
      return out;
    });
  }
  return { ...t, railroads };
}

// Dots no railroad uses.
export function strayDots(t: TrackData): number[] {
  const used = new Set<NodeRef>();
  for (const paths of Object.values(t.railroads))
    for (const p of paths) for (const r of p) used.add(r);
  return t.dots.filter((d) => !used.has(d.id)).map((d) => d.id);
}

// Drops paths that never got a second node (left behind by undo or a reload mid-line).
export function tidyTrack(t: TrackData): TrackData {
  const railroads: TrackData["railroads"] = {};
  for (const [r, paths] of Object.entries(t.railroads)) {
    const kept = paths.filter((p) => p.length >= 2);
    if (kept.length) railroads[r] = kept;
  }
  return { ...t, railroads };
}

// The separate connected pieces of a railroad's drawn track, largest first.
export function pieces(t: TrackData, railroad: string): NodeRef[][] {
  const parent = new Map<NodeRef, NodeRef>();
  const find = (r: NodeRef): NodeRef => {
    let x = r;
    while (parent.get(x) !== x) x = parent.get(x) ?? x;
    return x;
  };
  for (const p of t.railroads[railroad] ?? []) {
    if (p.length < 2) continue;
    for (const r of p) if (!parent.has(r)) parent.set(r, r);
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i];
      const b = p[i + 1];
      if (a !== undefined && b !== undefined) parent.set(find(a), find(b));
    }
  }
  const groups = new Map<NodeRef, NodeRef[]>();
  for (const r of parent.keys()) {
    const root = find(r);
    groups.set(root, [...(groups.get(root) ?? []), r]);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

export function pieceCount(t: TrackData, railroad: string): number {
  return pieces(t, railroad).length;
}

export type PosFn = (ref: NodeRef) => [number, number] | null;

// Two drawn links that cross without sharing a node, so trains can't switch there yet.
export interface OpenCrossing {
  x: number;
  y: number;
  a: [NodeRef, NodeRef];
  b: [NodeRef, NodeRef];
}

// Finds where links cross away from their ends. `sameNode` treats twin cities as one node.
export function openCrossings(
  t: TrackData,
  pos: PosFn,
  sameNode: (a: NodeRef, b: NodeRef) => boolean = (a, b) => a === b,
): OpenCrossing[] {
  const segs = new Map<string, [NodeRef, NodeRef]>();
  for (const l of allLinks(t)) {
    if (sameNode(l.a, l.b)) continue;
    segs.set([String(l.a), String(l.b)].sort().join("|"), [l.a, l.b]);
  }
  const list = [...segs.values()].flatMap((s) => {
    const p = pos(s[0]);
    const q = pos(s[1]);
    return p && q ? [{ s, p, q }] : [];
  });
  const out: OpenCrossing[] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const A = list[i];
      const B = list[j];
      if (!A || !B) continue;
      if (A.s.some((r) => B.s.some((q) => sameNode(r, q)))) continue;
      const [p, q, r, s] = [A.p, A.q, B.p, B.q];
      const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
      if (Math.abs(d) < 1e-9) continue;
      const ta =
        ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d;
      const tb =
        ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
      if (ta <= 0 || ta >= 1 || tb <= 0 || tb >= 1) continue;
      out.push({
        x: p[0] + (q[0] - p[0]) * ta,
        y: p[1] + (q[1] - p[1]) * ta,
        a: A.s,
        b: B.s,
      });
    }
  }
  return out.sort((m, n) => m.x - n.x);
}

// Joins two crossing links with a new crossing node.
export function connectCrossing(
  t: TrackData,
  c: OpenCrossing,
): [TrackData, number] {
  const [withDot, id] = insertDot(t, c.a[0], c.a[1], c.x, c.y, "crossing");
  return [spliceIntoLink(withDot, c.b[0], c.b[1], id), id];
}

// Regular dots where railroads meet without sharing any track through them: usually a crossing
// drawn as a dot. Shared runs and splits from a shared run aren't listed.
export function crossedDots(t: TrackData): number[] {
  // dot → railroad → keys of that railroad's links touching the dot
  const at = new Map<NodeRef, Map<string, Set<string>>>();
  for (const l of allLinks(t)) {
    const key = [String(l.a), String(l.b)].sort().join("|");
    for (const end of [l.a, l.b]) {
      const roads = at.get(end) ?? new Map<string, Set<string>>();
      roads.set(l.railroad, (roads.get(l.railroad) ?? new Set()).add(key));
      at.set(end, roads);
    }
  }
  const crossed = (roads: Map<string, Set<string>>) => {
    const sets = [...roads.values()];
    return sets.some((a, i) =>
      sets.slice(i + 1).some((b) => ![...a].some((k) => b.has(k))),
    );
  };
  return t.dots
    .filter((d) => {
      const roads = at.get(d.id);
      return d.kind === "dot" && roads !== undefined && crossed(roads);
    })
    .sort((a, b) => a.x - b.x)
    .map((d) => d.id);
}
