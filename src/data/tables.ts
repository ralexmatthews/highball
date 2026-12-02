import { type City } from "./cities.ts";
import { type RegionId } from "./regions.ts";

// Red die odd/even × white-dice sum.
export type Parity = "odd" | "even";

export interface Table<T extends string> {
  odd: T[]; // index 0 = sum 2
  even: T[];
}

export function sumProbability(sum: number): number {
  return (6 - Math.abs(sum - 7)) / 36;
}

export function lookup<T extends string>(
  table: Table<T>,
  parity: Parity,
  sum: number,
): T {
  const v = table[parity][sum - 2];
  if (v === undefined)
    throw new Error(`Table has no entry for ${parity} ${sum}`);
  return v;
}

// Chance a roll lands on `id`, summed over every slot it fills.
export function tableProbability<T extends string>(
  table: Table<T>,
  id: T,
): number {
  let p = 0;
  for (const parity of ["odd", "even"] as const) {
    table[parity].forEach((v, i) => {
      if (v === id) p += sumProbability(i + 2) / 2;
    });
  }
  return p;
}

// Transcribed from the board's destination charts. Comments are the white-dice sum.
export const REGION_TABLE: Table<RegionId> = {
  odd: [
    /*  2 */ "Plains",
    /*  3 */ "South East",
    /*  4 */ "South East",
    /*  5 */ "South East",
    /*  6 */ "North Central",
    /*  7 */ "North Central",
    /*  8 */ "North East",
    /*  9 */ "North East",
    /* 10 */ "North East",
    /* 11 */ "North East",
    /* 12 */ "North East",
  ],
  even: [
    /*  2 */ "South West",
    /*  3 */ "South Central",
    /*  4 */ "South Central",
    /*  5 */ "South Central",
    /*  6 */ "South West",
    /*  7 */ "South West",
    /*  8 */ "Plains",
    /*  9 */ "North West",
    /* 10 */ "North West",
    /* 11 */ "Plains",
    /* 12 */ "North West",
  ],
};

export const CITY_TABLES: Record<RegionId, Table<City>> = {
  "North East": {
    odd: [
      /*  2 */ "New York",
      /*  3 */ "New York",
      /*  4 */ "New York",
      /*  5 */ "Albany",
      /*  6 */ "Boston",
      /*  7 */ "Buffalo",
      /*  8 */ "Boston",
      /*  9 */ "Portland, ME",
      /* 10 */ "New York",
      /* 11 */ "New York",
      /* 12 */ "New York",
    ],
    even: [
      /*  2 */ "New York",
      /*  3 */ "Washington",
      /*  4 */ "Pittsburgh",
      /*  5 */ "Pittsburgh",
      /*  6 */ "Philadelphia",
      /*  7 */ "Washington",
      /*  8 */ "Philadelphia",
      /*  9 */ "Baltimore",
      /* 10 */ "Baltimore",
      /* 11 */ "Baltimore",
      /* 12 */ "New York",
    ],
  },
  "South East": {
    odd: [
      /*  2 */ "Charlotte",
      /*  3 */ "Charlotte",
      /*  4 */ "Chattanooga",
      /*  5 */ "Atlanta",
      /*  6 */ "Atlanta",
      /*  7 */ "Atlanta",
      /*  8 */ "Richmond",
      /*  9 */ "Knoxville",
      /* 10 */ "Mobile",
      /* 11 */ "Knoxville",
      /* 12 */ "Mobile",
    ],
    even: [
      /*  2 */ "Norfolk",
      /*  3 */ "Norfolk",
      /*  4 */ "Norfolk",
      /*  5 */ "Charleston",
      /*  6 */ "Miami",
      /*  7 */ "Jacksonville",
      /*  8 */ "Miami",
      /*  9 */ "Tampa",
      /* 10 */ "Tampa",
      /* 11 */ "Mobile",
      /* 12 */ "Norfolk",
    ],
  },
  "North Central": {
    odd: [
      /*  2 */ "Cleveland",
      /*  3 */ "Cleveland",
      /*  4 */ "Cleveland",
      /*  5 */ "Cleveland",
      /*  6 */ "Detroit",
      /*  7 */ "Detroit",
      /*  8 */ "Indianapolis",
      /*  9 */ "Milwaukee",
      /* 10 */ "Milwaukee",
      /* 11 */ "Chicago",
      /* 12 */ "Milwaukee",
    ],
    even: [
      /*  2 */ "Cincinnati",
      /*  3 */ "Chicago",
      /*  4 */ "Cincinnati",
      /*  5 */ "Cincinnati",
      /*  6 */ "Columbus",
      /*  7 */ "Chicago",
      /*  8 */ "Chicago",
      /*  9 */ "St. Louis",
      /* 10 */ "St. Louis",
      /* 11 */ "St. Louis",
      /* 12 */ "Chicago",
    ],
  },
  "South Central": {
    odd: [
      /*  2 */ "Memphis",
      /*  3 */ "Memphis",
      /*  4 */ "Memphis",
      /*  5 */ "Little Rock",
      /*  6 */ "New Orleans",
      /*  7 */ "Birmingham",
      /*  8 */ "Louisville",
      /*  9 */ "Nashville",
      /* 10 */ "Nashville",
      /* 11 */ "Louisville",
      /* 12 */ "Memphis",
    ],
    even: [
      /*  2 */ "Shreveport",
      /*  3 */ "Shreveport",
      /*  4 */ "Dallas",
      /*  5 */ "New Orleans",
      /*  6 */ "Dallas",
      /*  7 */ "San Antonio",
      /*  8 */ "Houston",
      /*  9 */ "Houston",
      /* 10 */ "Fort Worth",
      /* 11 */ "Fort Worth",
      /* 12 */ "Fort Worth",
    ],
  },
  Plains: {
    odd: [
      /*  2 */ "Kansas City",
      /*  3 */ "Kansas City",
      /*  4 */ "Denver",
      /*  5 */ "Denver",
      /*  6 */ "Denver",
      /*  7 */ "Kansas City",
      /*  8 */ "Kansas City",
      /*  9 */ "Kansas City",
      /* 10 */ "Pueblo",
      /* 11 */ "Pueblo",
      /* 12 */ "Oklahoma City",
    ],
    even: [
      /*  2 */ "Oklahoma City",
      /*  3 */ "St. Paul",
      /*  4 */ "Minneapolis",
      /*  5 */ "St. Paul",
      /*  6 */ "Minneapolis",
      /*  7 */ "Oklahoma City",
      /*  8 */ "Des Moines",
      /*  9 */ "Omaha",
      /* 10 */ "Omaha",
      /* 11 */ "Fargo",
      /* 12 */ "Fargo",
    ],
  },
  "North West": {
    odd: [
      /*  2 */ "Spokane",
      /*  3 */ "Spokane",
      /*  4 */ "Seattle",
      /*  5 */ "Seattle",
      /*  6 */ "Seattle",
      /*  7 */ "Seattle",
      /*  8 */ "Rapid City",
      /*  9 */ "Casper",
      /* 10 */ "Billings",
      /* 11 */ "Billings",
      /* 12 */ "Spokane",
    ],
    even: [
      /*  2 */ "Spokane",
      /*  3 */ "Salt Lake City",
      /*  4 */ "Salt Lake City",
      /*  5 */ "Salt Lake City",
      /*  6 */ "Portland, OR",
      /*  7 */ "Portland, OR",
      /*  8 */ "Portland, OR",
      /*  9 */ "Pocatello",
      /* 10 */ "Butte",
      /* 11 */ "Butte",
      /* 12 */ "Portland, OR",
    ],
  },
  "South West": {
    odd: [
      /*  2 */ "San Diego",
      /*  3 */ "San Diego",
      /*  4 */ "Reno",
      /*  5 */ "San Diego",
      /*  6 */ "Sacramento",
      /*  7 */ "Las Vegas",
      /*  8 */ "Phoenix",
      /*  9 */ "El Paso",
      /* 10 */ "Tucumcari",
      /* 11 */ "Phoenix",
      /* 12 */ "Phoenix",
    ],
    even: [
      /*  2 */ "Los Angeles",
      /*  3 */ "Oakland",
      /*  4 */ "Oakland",
      /*  5 */ "Oakland",
      /*  6 */ "Los Angeles",
      /*  7 */ "Los Angeles",
      /*  8 */ "Los Angeles",
      /*  9 */ "San Francisco",
      /* 10 */ "San Francisco",
      /* 11 */ "San Francisco",
      /* 12 */ "San Francisco",
    ],
  },
};
