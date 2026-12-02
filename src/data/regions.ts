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
    // TN and AL are split with South Central (see notes); WV has no cities
    states: ["VA", "WV", "NC", "SC", "GA", "FL", "TN", "AL"],
    fill: "#bfe0a8",
  },
  "North Central": {
    name: "North Central" as const,
    states: ["OH", "MI", "IN", "IL", "WI"],
    fill: "#cbbbe9",
  },
  "South Central": {
    name: "South Central" as const,
    // MS has no cities; kept here geographically
    states: ["TX", "LA", "MS", "AR", "KY"],
    fill: "#f6d29a",
  },
  Plains: {
    name: "Plains" as const,
    // MO is split with North Central (see notes); KS has no cities
    states: ["ND", "NE", "KS", "IA", "MO", "MN", "OK", "CO"],
    fill: "#b9bde9",
  },
  "North West": {
    name: "North West" as const,
    states: ["WA", "OR", "ID", "MT", "WY", "UT", "SD"],
    fill: "#f4e78c",
  },
  "South West": {
    name: "South West" as const,
    states: ["CA", "NV", "AZ", "NM"],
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
