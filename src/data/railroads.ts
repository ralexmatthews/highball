// Historical American railroads, roughly as they stood in the mid-1950s. Routes follow each road's
// main lines between board cities: ordered city-id waypoint lists where each consecutive pair is a
// leg that gets mileposts generated in board.ts. Prices are derived, never typed here.

import type { City } from "./cities";

export type LineStyle = "dots" | "dashes" | "squares" | "dashdot";

export interface RailroadDef {
  id: string;
  code: string;
  name: string;
  color: string;
  style: LineStyle;
  routes: readonly (readonly City[])[];
}

export const RAILROADS: readonly RailroadDef[] = [
  // Northeast
  {
    id: "prr",
    code: "PA",
    name: "Pennsylvania Railroad",
    color: "#8c2b24",
    style: "squares",
    routes: [
      [
        "New York",
        "Philadelphia",
        "Pittsburgh",
        "Columbus",
        "Indianapolis",
        "St. Louis",
      ],
      ["Philadelphia", "Baltimore", "Washington"],
      ["Pittsburgh", "Buffalo"],
      ["Pittsburgh", "Cleveland", "Columbus"],
      ["Columbus", "Cincinnati"],
      ["Chicago", "Indianapolis", "Louisville"],
    ],
  },
  {
    id: "nyc",
    code: "NYC",
    name: "New York Central",
    color: "#4a5568",
    style: "dashes",
    routes: [
      ["New York", "Albany", "Buffalo", "Cleveland", "Detroit", "Chicago"],
      ["Detroit", "Indianapolis", "St. Louis"],
      ["Detroit", "Cincinnati"],
    ],
  },
  {
    id: "bo",
    code: "B&O",
    name: "Baltimore & Ohio",
    color: "#1f4e9c",
    style: "dots",
    routes: [
      [
        "Chicago",
        "Pittsburgh",
        "Washington",
        "Baltimore",
        "Philadelphia",
        "New York",
      ],
      ["Washington", "Cincinnati", "St. Louis"],
    ],
  },
  {
    id: "nh",
    code: "NYNH&H",
    name: "New York, New Haven & Hartford",
    color: "#e53935",
    style: "dashdot",
    routes: [["New York", "Boston"]],
  },
  {
    id: "bm",
    code: "B&M",
    name: "Boston & Maine",
    color: "#1e88e5",
    style: "dashes",
    routes: [
      ["Portland, ME", "Boston"],
      ["Albany", "Boston"],
    ],
  },
  // Pocahontas and Southeast
  {
    id: "co",
    code: "C&O",
    name: "Chesapeake & Ohio",
    color: "#d4a017",
    style: "dashes",
    routes: [
      ["Chicago", "Cincinnati", "Richmond"],
      ["Louisville", "Richmond"],
      ["Buffalo", "Detroit", "Columbus", "Richmond"],
    ],
  },
  {
    id: "nw",
    code: "N&W",
    name: "Norfolk & Western",
    color: "#2b2b2b",
    style: "dots",
    routes: [
      ["Cincinnati", "Norfolk"],
      ["Columbus", "Norfolk"],
    ],
  },
  {
    id: "rfp",
    code: "RF&P",
    name: "Richmond, Fredericksburg & Potomac",
    color: "#5d4037",
    style: "dashes",
    routes: [["Washington", "Richmond"]],
  },
  {
    id: "sou",
    code: "SOU",
    name: "Southern Railway",
    color: "#2e7d32",
    style: "dashes",
    routes: [
      ["Washington", "Charlotte", "Atlanta", "Birmingham", "New Orleans"],
      ["Memphis", "Chattanooga", "Atlanta"],
      ["Memphis", "Birmingham"],
      ["Knoxville", "Atlanta"],
    ],
  },
  {
    id: "acl",
    code: "ACL",
    name: "Atlantic Coast Line",
    color: "#7b1fa2",
    style: "squares",
    routes: [
      ["Richmond", "Charleston", "Jacksonville", "Tampa"],
      ["Birmingham", "Atlanta", "Jacksonville"],
    ],
  },
  {
    id: "sal",
    code: "SAL",
    name: "Seaboard Air Line",
    color: "#ef6c00",
    style: "dashes",
    routes: [
      ["Richmond", "Jacksonville", "Tampa", "Miami"],
      ["Richmond", "Atlanta", "Birmingham"],
    ],
  },
  {
    id: "ln",
    code: "L&N",
    name: "Louisville & Nashville",
    color: "#1565c0",
    style: "dashes",
    routes: [
      [
        "Cincinnati",
        "Louisville",
        "Nashville",
        "Birmingham",
        "Mobile",
        "New Orleans",
      ],
      ["Nashville", "Chattanooga", "Atlanta"],
      ["Cincinnati", "Knoxville", "Atlanta"],
      ["Nashville", "Memphis"],
    ],
  },
  // Mid-America
  {
    id: "ic",
    code: "IC",
    name: "Illinois Central",
    color: "#558b2f",
    style: "squares",
    routes: [
      ["Chicago", "Memphis", "New Orleans"],
      ["St. Louis", "Memphis"],
      ["Louisville", "Memphis"],
      ["Shreveport", "New Orleans"],
    ],
  },
  {
    id: "gmo",
    code: "GM&O",
    name: "Gulf, Mobile & Ohio",
    color: "#a31545",
    style: "dashdot",
    routes: [
      ["Chicago", "St. Louis", "Mobile"],
      ["Chicago", "Kansas City"],
    ],
  },
  {
    id: "cbq",
    code: "CB&Q",
    name: "Chicago, Burlington & Quincy",
    color: "#6d4c41",
    style: "squares",
    routes: [
      ["Billings", "Casper", "Denver", "Pueblo", "Fort Worth"],
      ["Casper", "Omaha", "Chicago"],
      ["Denver", "Omaha", "Kansas City"],
      ["Chicago", "St. Louis"],
    ],
  },
  {
    id: "cnw",
    code: "C&NW",
    name: "Chicago & North Western",
    color: "#33691e",
    style: "dots",
    routes: [
      ["Chicago", "Omaha", "Casper"],
      ["Chicago", "Milwaukee", "Minneapolis", "Omaha"],
      ["Rapid City", "Minneapolis"],
      ["Rapid City", "Casper"],
    ],
  },
  {
    id: "milw",
    code: "CMStP&P",
    name: "Milwaukee Road",
    color: "#e64a19",
    style: "dashes",
    routes: [
      ["Chicago", "Milwaukee", "Minneapolis", "Butte", "Spokane", "Seattle"],
    ],
  },
  {
    id: "ri",
    code: "CRI&P",
    name: "Rock Island",
    color: "#b71c1c",
    style: "dots",
    routes: [
      ["Chicago", "Des Moines", "Omaha", "Denver"],
      [
        "Minneapolis",
        "Des Moines",
        "Kansas City",
        "Oklahoma City",
        "Fort Worth",
      ],
      ["Kansas City", "Denver"],
      ["Kansas City", "Tucumcari"],
      ["Memphis", "Little Rock", "Oklahoma City", "Tucumcari"],
    ],
  },
  // Southwest
  {
    id: "mp",
    code: "MP",
    name: "Missouri Pacific",
    color: "#283593",
    style: "dots",
    routes: [
      ["St. Louis", "Kansas City", "Pueblo"],
      ["St. Louis", "Little Rock", "Houston"],
      ["Kansas City", "Little Rock", "San Antonio"],
      ["Memphis", "Little Rock"],
    ],
  },
  {
    id: "tp",
    code: "T&P",
    name: "Texas & Pacific",
    color: "#6a1b9a",
    style: "dashes",
    routes: [["El Paso", "Fort Worth", "Dallas", "Shreveport", "New Orleans"]],
  },
  {
    id: "slsf",
    code: "SLSF",
    name: "St. Louis–San Francisco",
    color: "#00897b",
    style: "dots",
    routes: [
      ["St. Louis", "Oklahoma City"],
      ["St. Louis", "Dallas"],
      ["St. Louis", "Memphis", "Birmingham"],
      ["Kansas City", "Memphis"],
    ],
  },
  // West
  {
    id: "atsf",
    code: "AT&SF",
    name: "Atchison, Topeka & Santa Fe",
    color: "#0d47a1",
    style: "dashdot",
    routes: [
      ["Chicago", "Kansas City", "Pueblo", "Los Angeles", "San Diego"],
      ["Kansas City", "Oklahoma City", "Fort Worth", "Houston"],
      ["Los Angeles", "Oakland"],
      ["Los Angeles", "Phoenix"],
      ["Pueblo", "El Paso"],
      ["Pueblo", "Houston"],
    ],
  },
  {
    id: "up",
    code: "UP",
    name: "Union Pacific",
    color: "#e0b000",
    style: "squares",
    routes: [
      ["Portland, OR", "Pocatello", "Salt Lake City", "Denver", "Omaha"],
      ["Butte", "Pocatello"],
      ["Salt Lake City", "Las Vegas", "Los Angeles"],
      ["Denver", "Kansas City"],
    ],
  },
  {
    id: "sp",
    code: "SP",
    name: "Southern Pacific",
    color: "#e8590c",
    style: "dots",
    routes: [
      ["Portland, OR", "Sacramento", "Reno", "Salt Lake City"],
      ["Sacramento", "Oakland", "San Francisco"],
      [
        "San Francisco",
        "Los Angeles",
        "Phoenix",
        "El Paso",
        "San Antonio",
        "Houston",
        "New Orleans",
      ],
      ["El Paso", "Tucumcari"],
      ["Houston", "Shreveport"],
    ],
  },
  {
    id: "wp",
    code: "WP",
    name: "Western Pacific",
    color: "#78909c",
    style: "dashes",
    routes: [["Oakland", "Sacramento", "Salt Lake City"]],
  },
  {
    id: "drgw",
    code: "D&RGW",
    name: "Denver & Rio Grande Western",
    color: "#212121",
    style: "dashes",
    routes: [
      ["Salt Lake City", "Denver", "Pueblo"],
      ["Salt Lake City", "Pueblo"],
    ],
  },
  {
    id: "gn",
    code: "GN",
    name: "Great Northern",
    color: "#00695c",
    style: "dashes",
    routes: [
      ["Seattle", "Spokane", "Fargo", "Minneapolis", "St. Paul"],
      ["Spokane", "Portland, OR"],
      ["Spokane", "Butte"],
    ],
  },
  {
    id: "np",
    code: "NP",
    name: "Northern Pacific",
    color: "#d32f2f",
    style: "squares",
    routes: [
      [
        "Portland, OR",
        "Seattle",
        "Spokane",
        "Butte",
        "Billings",
        "Fargo",
        "Minneapolis",
        "St. Paul",
      ],
    ],
  },
];
