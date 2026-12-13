import { MILES_PER_DOT } from "../engine/constants.ts";
import { CITIES, TWIN_CITIES, type City, type CityObject } from "./cities.ts";
import { milesBetween, project } from "./geo.ts";
import {
  assignLineStyles,
  conflictKey,
  type Conflicts,
  type LineStyle,
} from "./railroadStyles.ts";
import { RAILROADS, type RailroadDef } from "./railroads.ts";
import { parseTrack, type NodeRef, type TrackData } from "./track.ts";
import trackJson from "./track.json" with { type: "json" };

export type NodeId = number;
export type EdgeId = number;

export interface BoardNode {
  id: NodeId;
  x: number;
  y: number;
  city: City | null;
  // The other city of a twin pair sharing this dot.
  twin: City | null;
  // Lines meet here between dots: trains may switch, but it isn't a space.
  crossing: boolean;
}

export interface BoardEdge {
  id: EdgeId;
  a: NodeId;
  b: NodeId;
  railroad: string;
  leg: number;
  // Where the drawn line starts and ends. Differs from the nodes' spots at a twin city.
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface Leg {
  id: number;
  // Node ids from one end to the other, inclusive. Hand-drawn links are two-node legs.
  nodes: NodeId[];
  // Drawn position of each node along the leg.
  points: [number, number][];
  railroads: string[];
}

export interface Railroad extends RailroadDef, LineStyle {
  dots: number;
  cities: City[];
  // True once the railroad comes from the track editor rather than generated city-to-city legs.
  drawn: boolean;
}

export interface Board {
  nodes: BoardNode[];
  edges: BoardEdge[];
  legs: Leg[];
  nodeEdges: EdgeId[][];
  cityNode: Record<string, NodeId>;
  // Each city's own spot on the map; twins share a node but keep their own squares.
  cityPos: Record<string, [number, number]>;
  railroads: Railroad[];
  railroadById: Record<string, Railroad>;
  // Changes whenever the track does, so saves from another layout can be told apart.
  signature: string;
}

export function legDots(a: CityObject, b: CityObject): number {
  return Math.max(
    1,
    Math.round(milesBetween(a.lat, a.lon, b.lat, b.lon) / MILES_PER_DOT),
  );
}

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// How strongly each pair of railroads should look different: every city they share counts most,
// running side by side counts once, and meeting at plain dots or crossings adds a little (capped).
function lineConflicts(
  nodes: BoardNode[],
  edges: BoardEdge[],
  legs: Leg[],
  nodeEdges: EdgeId[][],
): Conflicts {
  const cities: Conflicts = new Map();
  const dots: Conflicts = new Map();
  const lanes = new Set<string>();
  const pairs = (roads: Iterable<string>, fn: (key: string) => void) => {
    const list = [...new Set(roads)];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a !== undefined && b !== undefined) fn(conflictKey(a, b));
      }
  };
  nodes.forEach((n, i) => {
    const roads = (nodeEdges[i] ?? []).flatMap((e) => {
      const r = edges[e]?.railroad;
      return r === undefined ? [] : [r];
    });
    const into = n.city ? cities : dots;
    pairs(roads, (k) => into.set(k, (into.get(k) ?? 0) + 1));
  });
  for (const leg of legs) pairs(leg.railroads, (k) => lanes.add(k));
  const out: Conflicts = new Map();
  for (const k of new Set([...cities.keys(), ...dots.keys(), ...lanes]))
    out.set(
      k,
      (cities.get(k) ?? 0) * CITY_CONFLICT +
        (lanes.has(k) ? LANE_CONFLICT : 0) +
        Math.min(DOT_CONFLICT_CAP, dots.get(k) ?? 0),
    );
  return out;
}

const CITY_CONFLICT = 4;
const LANE_CONFLICT = 3;
const DOT_CONFLICT_CAP = 2;

// Railroads with hand-drawn paths in `track` use them; the rest fall back to generated legs along
// their city routes in railroads.ts.
export function buildBoard(
  cities: readonly CityObject[],
  defs: readonly RailroadDef[],
  track: TrackData = { dots: [], railroads: {} },
): Board {
  const nodes: BoardNode[] = [];
  const cityNode: Record<string, NodeId> = {};
  const cityPos: Record<string, [number, number]> = {};
  const cityByName = new Map<string, CityObject>();
  const twinOf = new Map<string, City>(
    TWIN_CITIES.map(([first, second]) => [second, first]),
  );
  for (const c of cities) {
    cityPos[c.name] = project(c.lon, c.lat);
    cityByName.set(c.name, c);
  }
  for (const c of cities) {
    if (twinOf.has(c.name)) continue;
    const [x, y] = cityPos[c.name] ?? [0, 0];
    cityNode[c.name] = nodes.length;
    nodes.push({
      id: nodes.length,
      x,
      y,
      city: c.name,
      twin: null,
      crossing: false,
    });
  }
  for (const [second, first] of twinOf) {
    const n = nodes[cityNode[first] ?? -1];
    if (!n || !cityByName.has(second)) continue;
    n.twin = second as City;
    cityNode[second] = n.id;
  }

  const dotById = new Map(track.dots.map((d) => [d.id, d]));
  const dotNode = new Map<number, NodeId>();
  const nodeOfRef = (ref: NodeRef, railroad: string): NodeId => {
    if (typeof ref === "string") {
      const n = cityNode[ref];
      if (n === undefined)
        throw new Error(`Track for ${railroad} uses unknown city ${ref}`);
      return n;
    }
    let n = dotNode.get(ref);
    if (n === undefined) {
      const d = dotById.get(ref);
      if (!d) throw new Error(`Track for ${railroad} uses unknown dot ${ref}`);
      n = nodes.length;
      nodes.push({
        id: n,
        x: d.x,
        y: d.y,
        city: null,
        twin: null,
        crossing: d.kind === "crossing",
      });
      dotNode.set(ref, n);
    }
    return n;
  };
  const refPos = (ref: NodeRef): [number, number] => {
    if (typeof ref === "string") return cityPos[ref] ?? [0, 0];
    const d = dotById.get(ref);
    return d ? [d.x, d.y] : [0, 0];
  };

  const legs: Leg[] = [];
  const legByKey = new Map<string, Leg>();
  const edges: BoardEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdges = (railroad: string, leg: Leg): number => {
    if (leg.railroads.includes(railroad)) return 0;
    leg.railroads.push(railroad);
    let added = 0;
    for (let k = 0; k + 1 < leg.nodes.length; k++) {
      const a = leg.nodes[k];
      const b = leg.nodes[k + 1];
      if (a === undefined || b === undefined) continue;
      const ek = `${railroad}:${Math.min(a, b)}:${Math.max(a, b)}`;
      if (edgeKeys.has(ek)) continue;
      edgeKeys.add(ek);
      const [ax, ay] = leg.points[k] ?? [0, 0];
      const [bx, by] = leg.points[k + 1] ?? [0, 0];
      edges.push({
        id: edges.length,
        a,
        b,
        railroad,
        leg: leg.id,
        ax,
        ay,
        bx,
        by,
      });
      added++;
    }
    return added;
  };

  const built = defs.map((def) => {
    const served = new Set<City>();
    const serve = (ref: NodeRef) => {
      if (typeof ref === "string" && cityByName.has(ref))
        served.add(ref as City);
    };
    const drawn = (track.railroads[def.id] ?? []).some((p) => p.length >= 2);
    let dots = 0;
    const crossingLinks = new Map<NodeId, number>();
    if (drawn) {
      for (const path of track.railroads[def.id] ?? []) {
        for (let i = 0; i + 1 < path.length; i++) {
          const ra = path[i];
          const rb = path[i + 1];
          if (ra === undefined || rb === undefined) continue;
          const a = nodeOfRef(ra, def.id);
          const b = nodeOfRef(rb, def.id);
          serve(ra);
          serve(rb);
          // Twin cities share a dot, so a link between them is no track at all.
          if (a === b) continue;
          // Keyed by what was drawn, so lines to either twin keep their own shape.
          const key = [String(ra), String(rb)].sort().join("|");
          let leg = legByKey.get(key);
          if (!leg) {
            leg = {
              id: legs.length,
              nodes: [a, b],
              points: [refPos(ra), refPos(rb)],
              railroads: [],
            };
            legs.push(leg);
            legByKey.set(key, leg);
          }
          if (!addEdges(def.id, leg)) continue;
          const ends = [a, b].filter((n) => nodes[n]?.crossing);
          if (!ends.length) dots++;
          for (const n of ends)
            crossingLinks.set(n, (crossingLinks.get(n) ?? 0) + 1);
        }
      }
      // A crossing isn't a space: k links meeting at one add k - 1 spaces (2 for a pass-through
      // is 1, a branch of 3 is 2).
      for (const k of crossingLinks.values()) dots += Math.max(0, k - 1);
    } else {
      for (const route of def.routes) {
        for (let i = 0; i + 1 < route.length; i++) {
          const fromId = route[i];
          const toId = route[i + 1];
          if (fromId === undefined || toId === undefined) continue;
          const [loId, hiId] = fromId < toId ? [fromId, toId] : [toId, fromId];
          const lo = cityByName.get(loId);
          const hi = cityByName.get(hiId);
          const start = nodes[cityNode[loId] ?? -1];
          const end = nodes[cityNode[hiId] ?? -1];
          if (!lo || !hi || !start || !end)
            throw new Error(`Missing city for ${def.id} ${loId}-${hiId}`);
          serve(loId);
          serve(hiId);
          const key = `${loId}|${hiId}`;
          let leg = legByKey.get(key);
          if (start.id === end.id) continue;
          if (!leg) {
            const count = legDots(lo, hi);
            const [x0, y0] = refPos(loId);
            const [x1, y1] = refPos(hiId);
            const legNodes: NodeId[] = [start.id];
            const points: [number, number][] = [[x0, y0]];
            for (let k = 1; k < count; k++) {
              const t = k / count;
              const id = nodes.length;
              const x = x0 + (x1 - x0) * t;
              const y = y0 + (y1 - y0) * t;
              nodes.push({ id, x, y, city: null, twin: null, crossing: false });
              legNodes.push(id);
              points.push([x, y]);
            }
            legNodes.push(end.id);
            points.push([x1, y1]);
            leg = {
              id: legs.length,
              nodes: legNodes,
              points,
              railroads: [],
            };
            legs.push(leg);
            legByKey.set(key, leg);
          }
          dots += addEdges(def.id, leg);
        }
      }
    }
    return { ...def, dots, drawn, cities: [...served] };
  });

  const nodeEdges: EdgeId[][] = nodes.map(() => []);
  for (const e of edges) {
    nodeEdges[e.a]?.push(e.id);
    nodeEdges[e.b]?.push(e.id);
  }

  const styles = assignLineStyles(
    built.map((r) => r.id),
    lineConflicts(nodes, edges, legs, nodeEdges),
  );
  const railroads: Railroad[] = built.map((r) => {
    const style = styles[r.id];
    if (!style) throw new Error(`No line style for ${r.id}`);
    return { ...r, ...style };
  });

  const signature = hash(
    nodes.map((n) => (n.crossing ? "x" : n.city ? "c" : ".")).join("") +
      edges.map((e) => `${e.a},${e.b},${e.railroad}`).join(";"),
  );

  return {
    nodes,
    edges,
    legs,
    nodeEdges,
    cityNode,
    cityPos,
    railroads,
    railroadById: Object.fromEntries(railroads.map((r) => [r.id, r])),
    signature,
  };
}

export const BOARD: Board = buildBoard(
  CITIES,
  RAILROADS,
  parseTrack(trackJson),
);

export function otherEnd(edge: BoardEdge, node: NodeId): NodeId {
  return edge.a === node ? edge.b : edge.a;
}

export function getEdge(id: EdgeId): BoardEdge {
  const e = BOARD.edges[id];
  if (!e) throw new Error(`Unknown edge ${id}`);
  return e;
}

export function getRailroad(id: string): Railroad {
  const r = BOARD.railroadById[id];
  if (!r) throw new Error(`Unknown railroad ${id}`);
  return r;
}

export function nodeOfCity(cityId: string): NodeId {
  const n = BOARD.cityNode[cityId];
  if (n === undefined) throw new Error(`City ${cityId} has no node`);
  return n;
}

export function cityPoint(city: string): [number, number] {
  const p = BOARD.cityPos[city];
  if (!p) throw new Error(`Unknown city ${city}`);
  return p;
}

export function cityAt(node: NodeId): City | null {
  return BOARD.nodes[node]?.city ?? null;
}

// Shortest dot counts from a node to every node, ignoring railroads.
export function bfsDistances(board: Board, from: NodeId): Int32Array {
  const dist = new Int32Array(board.nodes.length).fill(-1);
  dist[from] = 0;
  const queue: NodeId[] = [from];
  for (let qi = 0; qi < queue.length; qi++) {
    const n = queue[qi] as NodeId;
    const d = dist[n] as number;
    for (const eid of board.nodeEdges[n] ?? []) {
      const e = board.edges[eid];
      if (!e) continue;
      const m = otherEnd(e, n);
      if (dist[m] === -1) {
        dist[m] = d + 1;
        queue.push(m);
      }
    }
  }
  return dist;
}

// The city a step leads to, following its railroad through plain dots and crossings. Null when the
// line branches before reaching one.
export function heading(
  edgeId: EdgeId,
  from: NodeId,
  board: Board = BOARD,
): City | null {
  let edge = board.edges[edgeId];
  let at = from;
  const seen = new Set<EdgeId>();
  while (edge && !seen.has(edge.id)) {
    seen.add(edge.id);
    const next = otherEnd(edge, at);
    const node = board.nodes[next];
    if (!node) return null;
    if (node.city) return node.city;
    const railroad = edge.railroad;
    const onward = (board.nodeEdges[next] ?? [])
      .map((e) => board.edges[e])
      .filter(
        (e): e is BoardEdge =>
          !!e && e.railroad === railroad && e.id !== edge?.id,
      );
    if (onward.length !== 1) return null;
    at = next;
    edge = onward[0];
  }
  return null;
}
