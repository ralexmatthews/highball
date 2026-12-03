import { type RegionId } from "./regions.ts";

// prettier-ignore
export const CITIES = [
  // North East
  { name: "Portland, ME", state: "ME", region: "North East", lat: 43.66, lon: -70.26, weight: 1, },
  { name: "Boston", state: "MA", region: "North East", lat: 42.36, lon: -71.06, weight: 3, },
  { name: "Albany", state: "NY", region: "North East", lat: 42.65, lon: -73.76, weight: 1, },
  { name: "Buffalo", state: "NY", region: "North East", lat: 42.89, lon: -78.88, weight: 2, },
  { name: "New York", state: "NY", region: "North East", lat: 40.71, lon: -74.01, weight: 3, },
  { name: "Philadelphia", state: "PA", region: "North East", lat: 39.95, lon: -75.17, weight: 3, },
  { name: "Pittsburgh", state: "PA", region: "North East", lat: 40.44, lon: -80.0, weight: 2, },
  { name: "Baltimore", state: "MD", region: "North East", lat: 39.29, lon: -76.61, weight: 2, },
  { name: "Washington", state: "DC", region: "North East", lat: 38.91, lon: -77.04, weight: 2, },
  // South East
  { name: "Richmond", state: "VA", region: "South East", lat: 37.54, lon: -77.44, weight: 2, },
  { name: "Norfolk", state: "VA", region: "South East", lat: 36.85, lon: -76.29, weight: 1, },
  { name: "Charlotte", state: "NC", region: "South East", lat: 35.23, lon: -80.84, weight: 2, },
  { name: "Charleston", state: "SC", region: "South East", lat: 32.78, lon: -79.93, weight: 1, },
  { name: "Atlanta", state: "GA", region: "South East", lat: 33.75, lon: -84.39, weight: 3, },
  { name: "Jacksonville", state: "FL", region: "South East", lat: 30.33, lon: -81.66, weight: 2, },
  { name: "Tampa", state: "FL", region: "South East", lat: 27.95, lon: -82.46, weight: 1, },
  { name: "Miami", state: "FL", region: "South East", lat: 25.76, lon: -80.19, weight: 2, },
  { name: "Mobile", state: "AL", region: "South East", lat: 30.7, lon: -88.04, weight: 1, },
  { name: "Knoxville", state: "TN", region: "South East", lat: 35.96, lon: -83.92, weight: 1, },
  { name: "Chattanooga", state: "TN", region: "South East", lat: 35.05, lon: -85.31, weight: 1, },
  // North Central
  { name: "Chicago", state: "IL", region: "North Central", lat: 41.88, lon: -87.63, weight: 3, },
  { name: "Milwaukee", state: "WI", region: "North Central", lat: 43.04, lon: -87.91, weight: 2, },
  { name: "Detroit", state: "MI", region: "North Central", lat: 42.33, lon: -83.05, weight: 3, },
  { name: "Cleveland", state: "OH", region: "North Central", lat: 41.5, lon: -81.69, weight: 2, },
  { name: "Columbus", state: "OH", region: "North Central", lat: 39.96, lon: -83.0, weight: 1, },
  { name: "Cincinnati", state: "OH", region: "North Central", lat: 39.1, lon: -84.51, weight: 2, },
  { name: "Indianapolis", state: "IN", region: "North Central", lat: 39.77, lon: -86.16, weight: 2, },
  { name: "St. Louis", state: "MO", region: "North Central", lat: 38.63, lon: -90.2, weight: 3, },
  // South Central
  { name: "Birmingham", state: "AL", region: "South Central", lat: 33.52, lon: -86.81, weight: 2, },
  { name: "Nashville", state: "TN", region: "South Central", lat: 36.16, lon: -86.78, weight: 2, },
  { name: "Memphis", state: "TN", region: "South Central", lat: 35.15, lon: -90.05, weight: 2, },
  { name: "Louisville", state: "KY", region: "South Central", lat: 38.25, lon: -85.76, weight: 2, },
  { name: "New Orleans", state: "LA", region: "South Central", lat: 29.95, lon: -90.07, weight: 3, },
  { name: "Shreveport", state: "LA", region: "South Central", lat: 32.53, lon: -93.75, weight: 1, },
  { name: "Little Rock", state: "AR", region: "South Central", lat: 34.75, lon: -92.29, weight: 1, },
  { name: "Dallas", state: "TX", region: "South Central", lat: 32.78, lon: -96.8, weight: 3, },
  { name: "Fort Worth", state: "TX", region: "South Central", lat: 32.76, lon: -97.33, weight: 2, },
  { name: "Houston", state: "TX", region: "South Central", lat: 29.76, lon: -95.37, weight: 3, },
  { name: "San Antonio", state: "TX", region: "South Central", lat: 29.42, lon: -98.49, weight: 2, },
  // Plains
  { name: "Kansas City", state: "MO", region: "Plains", lat: 39.1, lon: -94.58, weight: 3, },
  { name: "Oklahoma City", state: "OK", region: "Plains", lat: 35.47, lon: -97.52, weight: 2, },
  { name: "Des Moines", state: "IA", region: "Plains", lat: 41.59, lon: -93.62, weight: 1, },
  { name: "Omaha", state: "NE", region: "Plains", lat: 41.26, lon: -95.93, weight: 2, },
  { name: "Fargo", state: "ND", region: "Plains", lat: 46.88, lon: -96.79, weight: 1, },
  { name: "Minneapolis", state: "MN", region: "Plains", lat: 44.98, lon: -93.27, weight: 2, },
  { name: "St. Paul", state: "MN", region: "Plains", lat: 44.95, lon: -93.09, weight: 1, },
  { name: "Denver", state: "CO", region: "Plains", lat: 39.74, lon: -104.99, weight: 3, },
  { name: "Pueblo", state: "CO", region: "Plains", lat: 38.25, lon: -104.61, weight: 1, },
  // North West
  { name: "Seattle", state: "WA", region: "North West", lat: 47.61, lon: -122.33, weight: 3, },
  { name: "Spokane", state: "WA", region: "North West", lat: 47.66, lon: -117.43, weight: 1, },
  { name: "Portland, OR", state: "OR", region: "North West", lat: 45.52, lon: -122.68, weight: 2, },
  { name: "Billings", state: "MT", region: "North West", lat: 45.78, lon: -108.5, weight: 1, },
  { name: "Butte", state: "MT", region: "North West", lat: 46.0, lon: -112.53, weight: 1, },
  { name: "Pocatello", state: "ID", region: "North West", lat: 42.87, lon: -112.45, weight: 1, },
  { name: "Salt Lake City", state: "UT", region: "North West", lat: 40.76, lon: -111.89, weight: 2, },
  { name: "Casper", state: "WY", region: "North West", lat: 42.85, lon: -106.33, weight: 1, },
  { name: "Rapid City", state: "SD", region: "North West", lat: 44.08, lon: -103.23, weight: 1, },
  // South West
  { name: "Sacramento", state: "CA", region: "South West", lat: 38.58, lon: -121.49, weight: 2, },
  { name: "San Francisco", state: "CA", region: "South West", lat: 37.77, lon: -122.42, weight: 3, },
  { name: "Oakland", state: "CA", region: "South West", lat: 37.8, lon: -122.27, weight: 2, },
  { name: "Los Angeles", state: "CA", region: "South West", lat: 34.05, lon: -118.24, weight: 3, },
  { name: "San Diego", state: "CA", region: "South West", lat: 32.72, lon: -117.16, weight: 2, },
  { name: "Reno", state: "NV", region: "South West", lat: 39.53, lon: -119.81, weight: 1, },
  { name: "Las Vegas", state: "NV", region: "South West", lat: 36.17, lon: -115.14, weight: 1, },
  { name: "Phoenix", state: "AZ", region: "South West", lat: 33.45, lon: -112.07, weight: 2, },
  { name: "Tucumcari", state: "NM", region: "South West", lat: 35.17, lon: -103.72, weight: 1, },
  { name: "El Paso", state: "TX", region: "South West", lat: 31.76, lon: -106.49, weight: 1, },
] as const;

export type CityDef = (typeof CITIES)[number];
export type CityObject = CityDef & { region: RegionId };

export type City = (typeof CITIES)[number]["name"];

// Each pair counts as one dot for movement but stays two cities for destinations and payoffs.
// The first city of a pair holds the shared dot.
export const TWIN_CITIES: readonly (readonly [City, City])[] = [
  ["Minneapolis", "St. Paul"],
  ["San Francisco", "Oakland"],
];

export const CITY_BY_NAME: Readonly<Record<City, CityObject>> =
  Object.fromEntries(CITIES.map((c) => [c.name, c])) as Record<
    City,
    CityObject
  >;

export function getCity(name: City): CityObject {
  const c = CITY_BY_NAME[name];
  if (!c) throw new Error(`Unknown city ${name}`);
  return c;
}

export function citiesInRegion(region: RegionId): CityObject[] {
  return CITIES.filter((c) => c.region === region);
}
