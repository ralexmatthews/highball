// Historical American railroads, roughly as they stood in the mid-1950s. Routes follow each road's
// main lines between board cities: ordered city-id waypoint lists where each consecutive pair is a
// leg that gets mileposts generated in board.ts. Prices are the board game's own railroad prices.

import type { City } from "./cities.ts";

export interface RailroadDef {
  id: string;
  code: string;
  name: string;
  price: number;
  routes: readonly (readonly City[])[];
}

export const RAILROADS: readonly RailroadDef[] = [
  // Northeast
  {
    id: "prr",
    code: "PA",
    name: "Pennsylvania Railroad",
    price: 30_000,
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
    price: 28_000,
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
    price: 24_000,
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
    price: 4_000,
    routes: [["New York", "Boston"]],
  },
  {
    id: "bm",
    code: "B&M",
    name: "Boston & Maine",
    price: 4_000,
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
    price: 20_000,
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
    price: 12_000,
    routes: [
      ["Cincinnati", "Norfolk"],
      ["Columbus", "Norfolk"],
    ],
  },
  {
    id: "rfp",
    code: "RF&P",
    name: "Richmond, Fredericksburg & Potomac",
    price: 4_000,
    routes: [["Washington", "Richmond"]],
  },
  {
    id: "sou",
    code: "SOU",
    name: "Southern Railway",
    price: 20_000,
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
    price: 12_000,
    routes: [
      ["Richmond", "Charleston", "Jacksonville", "Tampa"],
      ["Birmingham", "Atlanta", "Jacksonville"],
    ],
  },
  {
    id: "sal",
    code: "SAL",
    name: "Seaboard Air Line",
    price: 14_000,
    routes: [
      ["Richmond", "Jacksonville", "Tampa", "Miami"],
      ["Richmond", "Atlanta", "Birmingham"],
    ],
  },
  {
    id: "ln",
    code: "L&N",
    name: "Louisville & Nashville",
    price: 18_000,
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
    price: 14_000,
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
    price: 12_000,
    routes: [
      ["Chicago", "St. Louis", "Mobile"],
      ["Chicago", "Kansas City"],
    ],
  },
  {
    id: "cbq",
    code: "CB&Q",
    name: "Chicago, Burlington & Quincy",
    price: 20_000,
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
    price: 14_000,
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
    price: 18_000,
    routes: [
      ["Chicago", "Milwaukee", "Minneapolis", "Butte", "Spokane", "Seattle"],
    ],
  },
  {
    id: "ri",
    code: "CRI&P",
    name: "Rock Island",
    price: 29_000,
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
    price: 21_000,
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
    price: 10_000,
    routes: [["El Paso", "Fort Worth", "Dallas", "Shreveport", "New Orleans"]],
  },
  {
    id: "slsf",
    code: "SLSF",
    name: "St. Louis–San Francisco",
    price: 19_000,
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
    price: 40_000,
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
    price: 40_000,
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
    price: 42_000,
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
    price: 8_000,
    routes: [["Oakland", "Sacramento", "Salt Lake City"]],
  },
  {
    id: "drgw",
    code: "D&RGW",
    name: "Denver & Rio Grande Western",
    price: 6_000,
    routes: [
      ["Salt Lake City", "Denver", "Pueblo"],
      ["Salt Lake City", "Pueblo"],
    ],
  },
  {
    id: "gn",
    code: "GN",
    name: "Great Northern",
    price: 17_000,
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
    price: 14_000,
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
