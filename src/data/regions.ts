import { project } from "./geo.ts";

export const REGIONS = {
  "North East": {
    name: "North East" as const,
    // NH, VT, RI, CT, NJ, DE have no cities; kept here geographically
    states: [
      "ME",
      "NH",
      "VT",
      "MA",
      "RI",
      "CT",
      "NY",
      "NJ",
      "PA",
      "DE",
      "MD",
      "DC",
    ],
    fill: "#f4b6c2",
  },
  "South East": {
    name: "South East" as const,
    // WV has no cities; AL is split (see STATE_SPLITS)
    states: ["VA", "WV", "NC", "SC", "GA", "FL", "AL"],
    fill: "#bfe0a8",
  },
  "North Central": {
    name: "North Central" as const,
    states: ["OH", "MI", "IN", "IL", "WI"],
    fill: "#cbbbe9",
  },
  "South Central": {
    name: "South Central" as const,
    // MS has no cities; TN, TX are split (see STATE_SPLITS)
    states: ["TX", "LA", "MS", "AR", "KY", "TN"],
    fill: "#f6d29a",
  },
  Plains: {
    name: "Plains" as const,
    // KS has no cities; MO, SD are split (see STATE_SPLITS)
    states: ["ND", "NE", "KS", "IA", "MO", "MN", "OK", "CO", "SD"],
    fill: "#b9bde9",
  },
  "North West": {
    name: "North West" as const,
    states: ["WA", "OR", "ID", "MT", "WY"],
    fill: "#f4e78c",
  },
  "South West": {
    name: "South West" as const,
    // UT is split (see STATE_SPLITS)
    states: ["CA", "NV", "AZ", "NM", "UT"],
    fill: "#f5bf8a",
  },
} satisfies Record<string, { name: string; states: string[]; fill: string }>;

export type RegionId = keyof typeof REGIONS;
export type Region = (typeof REGIONS)[RegionId];

export const REGION_IDS = Object.keys(REGIONS) as RegionId[];

export function regionOfState(postal: string): RegionId | null {
  for (const id of REGION_IDS) {
    if (REGIONS[id].states.includes(postal)) return id;
  }
  return null;
}

// Board regions don't follow state lines everywhere. Each split gives part of a state
// (a lon/lat ring, padded past the state's edges) to another region.
export const STATE_SPLITS: readonly {
  state: string;
  region: RegionId;
  ring: readonly (readonly [number, number])[];
}[] = [
  // Knoxville, Chattanooga
  { state: "TN", region: "South East", ring: box(-85.6, 34.5, -81.3, 37) },
  // Birmingham
  { state: "AL", region: "South Central", ring: box(-88.8, 32.7, -84.6, 35.3) },
  // St. Louis
  { state: "MO", region: "North Central", ring: box(-91.6, 35.8, -88.9, 40.8) },
  // Salt Lake City
  { state: "UT", region: "North West", ring: box(-114.3, 39, -108.8, 42.3) },
  // Rapid City
  { state: "SD", region: "North West", ring: box(-104.3, 42.3, -101, 46.2) },
  // El Paso
  { state: "TX", region: "South West", ring: box(-106.9, 28.8, -103, 32.1) },
];

function box(w: number, s: number, e: number, n: number): [number, number][] {
  return [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ];
}

export function projectedSplits(
  state: string,
): { region: RegionId; ring: [number, number][] }[] {
  return STATE_SPLITS.filter((s) => s.state === state).map((s) => ({
    region: s.region,
    ring: s.ring.map(([lon, lat]) => project(lon, lat)),
  }));
}

function inRing(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  ring.forEach(([xi, yi], i) => {
    const prev = ring[(i + ring.length - 1) % ring.length];
    if (!prev) return;
    const [xj, yj] = prev;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  });
  return inside;
}

// Region of a point in a state, honoring splits. Ring edges are straight in map space.
export function regionAt(
  state: string,
  lon: number,
  lat: number,
): RegionId | null {
  const [x, y] = project(lon, lat);
  const split = projectedSplits(state).find((s) => inRing(x, y, s.ring));
  return split ? split.region : regionOfState(state);
}
