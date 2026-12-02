import { regionOfState, type RegionId } from './regions.ts'

export interface CityDef {
  id: string
  name: string
  state: string
  lat: number
  lon: number
  // Size class: drives square size and railroad prices.
  weight: 1 | 2 | 3
  // Approximate 1950 metro population, in thousands: drives destination odds.
  pop: number
}

export interface City extends CityDef {
  region: RegionId
}

// prettier-ignore
const DEFS: CityDef[] = [
  // Northeast
  { id: 'portland_me', name: 'Portland', state: 'ME', lat: 43.66, lon: -70.26, weight: 1, pop: 120 },
  { id: 'boston', name: 'Boston', state: 'MA', lat: 42.36, lon: -71.06, weight: 3, pop: 2370 },
  { id: 'hartford', name: 'Hartford', state: 'CT', lat: 41.76, lon: -72.67, weight: 1, pop: 360 },
  { id: 'albany', name: 'Albany', state: 'NY', lat: 42.65, lon: -73.76, weight: 1, pop: 515 },
  { id: 'syracuse', name: 'Syracuse', state: 'NY', lat: 43.05, lon: -76.15, weight: 1, pop: 340 },
  { id: 'buffalo', name: 'Buffalo', state: 'NY', lat: 42.89, lon: -78.88, weight: 2, pop: 1090 },
  { id: 'new_york', name: 'New York', state: 'NY', lat: 40.71, lon: -74.01, weight: 3, pop: 12900 },
  { id: 'philadelphia', name: 'Philadelphia', state: 'PA', lat: 39.95, lon: -75.17, weight: 3, pop: 3670 },
  { id: 'harrisburg', name: 'Harrisburg', state: 'PA', lat: 40.27, lon: -76.88, weight: 1, pop: 290 },
  { id: 'pittsburgh', name: 'Pittsburgh', state: 'PA', lat: 40.44, lon: -79.99, weight: 2, pop: 2210 },
  { id: 'baltimore', name: 'Baltimore', state: 'MD', lat: 39.29, lon: -76.61, weight: 2, pop: 1340 },
  { id: 'washington', name: 'Washington', state: 'DC', lat: 38.9, lon: -77.04, weight: 2, pop: 1460 },
  { id: 'providence', name: 'Providence', state: 'RI', lat: 41.82, lon: -71.41, weight: 2, pop: 740 },
  // Southeast
  { id: 'richmond', name: 'Richmond', state: 'VA', lat: 37.54, lon: -77.44, weight: 2, pop: 330 },
  { id: 'norfolk', name: 'Norfolk', state: 'VA', lat: 36.85, lon: -76.29, weight: 1, pop: 450 },
  { id: 'charleston_wv', name: 'Charleston WV', state: 'WV', lat: 38.35, lon: -81.63, weight: 1, pop: 320 },
  { id: 'raleigh', name: 'Raleigh', state: 'NC', lat: 35.78, lon: -78.64, weight: 1, pop: 135 },
  { id: 'charlotte', name: 'Charlotte', state: 'NC', lat: 35.23, lon: -80.84, weight: 2, pop: 200 },
  { id: 'charleston_sc', name: 'Charleston', state: 'SC', lat: 32.78, lon: -79.93, weight: 1, pop: 165 },
  { id: 'savannah', name: 'Savannah', state: 'GA', lat: 32.08, lon: -81.09, weight: 1, pop: 150 },
  { id: 'atlanta', name: 'Atlanta', state: 'GA', lat: 33.75, lon: -84.39, weight: 3, pop: 670 },
  { id: 'jacksonville', name: 'Jacksonville', state: 'FL', lat: 30.33, lon: -81.66, weight: 2, pop: 300 },
  { id: 'tampa', name: 'Tampa', state: 'FL', lat: 27.95, lon: -82.46, weight: 1, pop: 410 },
  { id: 'miami', name: 'Miami', state: 'FL', lat: 25.76, lon: -80.19, weight: 2, pop: 495 },
  { id: 'birmingham', name: 'Birmingham', state: 'AL', lat: 33.52, lon: -86.8, weight: 2, pop: 560 },
  { id: 'mobile', name: 'Mobile', state: 'AL', lat: 30.69, lon: -88.04, weight: 1, pop: 230 },
  { id: 'knoxville', name: 'Knoxville', state: 'TN', lat: 35.96, lon: -83.92, weight: 1, pop: 340 },
  { id: 'nashville', name: 'Nashville', state: 'TN', lat: 36.16, lon: -86.78, weight: 2, pop: 320 },
  { id: 'memphis', name: 'Memphis', state: 'TN', lat: 35.15, lon: -90.05, weight: 2, pop: 480 },
  { id: 'louisville', name: 'Louisville', state: 'KY', lat: 38.25, lon: -85.76, weight: 2, pop: 580 },
  { id: 'roanoke', name: 'Roanoke', state: 'VA', lat: 37.27, lon: -79.94, weight: 1, pop: 135 },
  { id: 'columbia_sc', name: 'Columbia', state: 'SC', lat: 34.0, lon: -81.03, weight: 1, pop: 140 },
  { id: 'chattanooga', name: 'Chattanooga', state: 'TN', lat: 35.05, lon: -85.31, weight: 1, pop: 245 },
  { id: 'montgomery', name: 'Montgomery', state: 'AL', lat: 32.37, lon: -86.3, weight: 1, pop: 140 },
  // Great Lakes
  { id: 'chicago', name: 'Chicago', state: 'IL', lat: 41.88, lon: -87.63, weight: 3, pop: 5500 },
  { id: 'peoria', name: 'Peoria', state: 'IL', lat: 40.69, lon: -89.59, weight: 1, pop: 250 },
  { id: 'milwaukee', name: 'Milwaukee', state: 'WI', lat: 43.04, lon: -87.91, weight: 2, pop: 870 },
  { id: 'minneapolis', name: 'Minneapolis–St. Paul', state: 'MN', lat: 44.96, lon: -93.17, weight: 3, pop: 1120 },
  { id: 'duluth', name: 'Duluth', state: 'MN', lat: 46.79, lon: -92.1, weight: 1, pop: 250 },
  { id: 'detroit', name: 'Detroit', state: 'MI', lat: 42.33, lon: -83.05, weight: 3, pop: 3020 },
  { id: 'grand_rapids', name: 'Grand Rapids', state: 'MI', lat: 42.96, lon: -85.67, weight: 1, pop: 290 },
  { id: 'toledo', name: 'Toledo', state: 'OH', lat: 41.65, lon: -83.54, weight: 1, pop: 395 },
  { id: 'cleveland', name: 'Cleveland', state: 'OH', lat: 41.5, lon: -81.69, weight: 2, pop: 1470 },
  { id: 'columbus', name: 'Columbus', state: 'OH', lat: 39.96, lon: -83.0, weight: 1, pop: 500 },
  { id: 'cincinnati', name: 'Cincinnati', state: 'OH', lat: 39.1, lon: -84.51, weight: 2, pop: 900 },
  { id: 'indianapolis', name: 'Indianapolis', state: 'IN', lat: 39.77, lon: -86.16, weight: 2, pop: 550 },
  { id: 'fort_wayne', name: 'Fort Wayne', state: 'IN', lat: 41.08, lon: -85.14, weight: 1, pop: 185 },
  { id: 'galesburg', name: 'Galesburg', state: 'IL', lat: 40.95, lon: -90.37, weight: 1, pop: 35 },
  { id: 'springfield_il', name: 'Springfield IL', state: 'IL', lat: 39.8, lon: -89.64, weight: 1, pop: 130 },
  // Gulf
  { id: 'new_orleans', name: 'New Orleans', state: 'LA', lat: 29.95, lon: -90.07, weight: 3, pop: 685 },
  { id: 'shreveport', name: 'Shreveport', state: 'LA', lat: 32.53, lon: -93.75, weight: 1, pop: 215 },
  { id: 'jackson', name: 'Jackson', state: 'MS', lat: 32.3, lon: -90.18, weight: 1, pop: 140 },
  { id: 'little_rock', name: 'Little Rock', state: 'AR', lat: 34.75, lon: -92.29, weight: 1, pop: 195 },
  { id: 'tulsa', name: 'Tulsa', state: 'OK', lat: 36.15, lon: -95.99, weight: 1, pop: 250 },
  { id: 'oklahoma_city', name: 'Oklahoma City', state: 'OK', lat: 35.47, lon: -97.52, weight: 2, pop: 325 },
  { id: 'dallas', name: 'Dallas', state: 'TX', lat: 32.78, lon: -96.8, weight: 3, pop: 615 },
  { id: 'houston', name: 'Houston', state: 'TX', lat: 29.76, lon: -95.37, weight: 3, pop: 805 },
  { id: 'austin', name: 'Austin', state: 'TX', lat: 30.27, lon: -97.74, weight: 1, pop: 160 },
  { id: 'san_antonio', name: 'San Antonio', state: 'TX', lat: 29.42, lon: -98.49, weight: 2, pop: 500 },
  { id: 'corpus_christi', name: 'Corpus Christi', state: 'TX', lat: 27.8, lon: -97.4, weight: 1, pop: 165 },
  { id: 'amarillo', name: 'Amarillo', state: 'TX', lat: 35.22, lon: -101.83, weight: 1, pop: 90 },
  { id: 'el_paso', name: 'El Paso', state: 'TX', lat: 31.76, lon: -106.49, weight: 1, pop: 195 },
  { id: 'fort_worth', name: 'Fort Worth', state: 'TX', lat: 32.76, lon: -97.33, weight: 2, pop: 360 },
  { id: 'texarkana', name: 'Texarkana', state: 'TX', lat: 33.43, lon: -94.05, weight: 1, pop: 70 },
  { id: 'beaumont', name: 'Beaumont', state: 'TX', lat: 30.08, lon: -94.1, weight: 1, pop: 195 },
  { id: 'pine_bluff', name: 'Pine Bluff', state: 'AR', lat: 34.23, lon: -92.0, weight: 1, pop: 80 },
  { id: 'meridian', name: 'Meridian', state: 'MS', lat: 32.36, lon: -88.7, weight: 1, pop: 45 },
  // Heartland
  { id: 'st_louis', name: 'St. Louis', state: 'MO', lat: 38.63, lon: -90.2, weight: 3, pop: 1680 },
  { id: 'springfield_mo', name: 'Springfield MO', state: 'MO', lat: 37.21, lon: -93.29, weight: 1, pop: 105 },
  { id: 'kansas_city', name: 'Kansas City', state: 'MO', lat: 39.1, lon: -94.58, weight: 3, pop: 815 },
  { id: 'des_moines', name: 'Des Moines', state: 'IA', lat: 41.59, lon: -93.62, weight: 1, pop: 225 },
  { id: 'omaha', name: 'Omaha', state: 'NE', lat: 41.26, lon: -95.93, weight: 2, pop: 365 },
  { id: 'lincoln', name: 'Lincoln', state: 'NE', lat: 40.81, lon: -96.7, weight: 1, pop: 120 },
  { id: 'north_platte', name: 'North Platte', state: 'NE', lat: 41.12, lon: -100.77, weight: 1, pop: 15 },
  { id: 'wichita', name: 'Wichita', state: 'KS', lat: 37.69, lon: -97.34, weight: 1, pop: 220 },
  { id: 'dodge_city', name: 'Dodge City', state: 'KS', lat: 37.75, lon: -100.02, weight: 1, pop: 11 },
  { id: 'sioux_falls', name: 'Sioux Falls', state: 'SD', lat: 43.55, lon: -96.73, weight: 1, pop: 70 },
  { id: 'rapid_city', name: 'Rapid City', state: 'SD', lat: 44.08, lon: -103.23, weight: 1, pop: 33 },
  { id: 'fargo', name: 'Fargo', state: 'ND', lat: 46.88, lon: -96.79, weight: 1, pop: 60 },
  { id: 'bismarck', name: 'Bismarck', state: 'ND', lat: 46.81, lon: -100.78, weight: 1, pop: 20 },
  { id: 'minot', name: 'Minot', state: 'ND', lat: 48.23, lon: -101.3, weight: 1, pop: 22 },
  { id: 'topeka', name: 'Topeka', state: 'KS', lat: 39.05, lon: -95.68, weight: 1, pop: 105 },
  { id: 'cedar_rapids', name: 'Cedar Rapids', state: 'IA', lat: 41.98, lon: -91.67, weight: 1, pop: 105 },
  // Mountain
  { id: 'denver', name: 'Denver', state: 'CO', lat: 39.74, lon: -104.99, weight: 3, pop: 565 },
  { id: 'grand_junction', name: 'Grand Junction', state: 'CO', lat: 39.06, lon: -108.55, weight: 1, pop: 15 },
  { id: 'cheyenne', name: 'Cheyenne', state: 'WY', lat: 41.14, lon: -104.82, weight: 1, pop: 32 },
  { id: 'rock_springs', name: 'Rock Springs', state: 'WY', lat: 41.59, lon: -109.2, weight: 1, pop: 11 },
  { id: 'billings', name: 'Billings', state: 'MT', lat: 45.78, lon: -108.5, weight: 1, pop: 55 },
  { id: 'butte', name: 'Butte', state: 'MT', lat: 46.0, lon: -112.53, weight: 1, pop: 50 },
  { id: 'boise', name: 'Boise', state: 'ID', lat: 43.62, lon: -116.2, weight: 1, pop: 34 },
  { id: 'pocatello', name: 'Pocatello', state: 'ID', lat: 42.87, lon: -112.45, weight: 1, pop: 26 },
  { id: 'salt_lake_city', name: 'Salt Lake City', state: 'UT', lat: 40.76, lon: -111.89, weight: 2, pop: 275 },
  { id: 'reno', name: 'Reno', state: 'NV', lat: 39.53, lon: -119.81, weight: 1, pop: 50 },
  { id: 'las_vegas', name: 'Las Vegas', state: 'NV', lat: 36.17, lon: -115.14, weight: 1, pop: 50 },
  { id: 'flagstaff', name: 'Flagstaff', state: 'AZ', lat: 35.2, lon: -111.65, weight: 1, pop: 8 },
  { id: 'phoenix', name: 'Phoenix', state: 'AZ', lat: 33.45, lon: -112.07, weight: 2, pop: 330 },
  { id: 'tucson', name: 'Tucson', state: 'AZ', lat: 32.22, lon: -110.97, weight: 1, pop: 140 },
  { id: 'albuquerque', name: 'Albuquerque', state: 'NM', lat: 35.08, lon: -106.65, weight: 2, pop: 145 },
  { id: 'tucumcari', name: 'Tucumcari', state: 'NM', lat: 35.17, lon: -103.72, weight: 1, pop: 8 },
  { id: 'pueblo', name: 'Pueblo', state: 'CO', lat: 38.25, lon: -104.61, weight: 1, pop: 90 },
  { id: 'casper', name: 'Casper', state: 'WY', lat: 42.87, lon: -106.31, weight: 1, pop: 24 },
  { id: 'miles_city', name: 'Miles City', state: 'MT', lat: 46.41, lon: -105.84, weight: 1, pop: 9 },
  { id: 'havre', name: 'Havre', state: 'MT', lat: 48.55, lon: -109.68, weight: 1, pop: 10 },
  { id: 'winnemucca', name: 'Winnemucca', state: 'NV', lat: 40.97, lon: -117.74, weight: 1, pop: 3 },
  // Pacific
  { id: 'seattle', name: 'Seattle', state: 'WA', lat: 47.61, lon: -122.33, weight: 3, pop: 845 },
  { id: 'spokane', name: 'Spokane', state: 'WA', lat: 47.66, lon: -117.43, weight: 1, pop: 220 },
  { id: 'portland_or', name: 'Portland', state: 'OR', lat: 45.52, lon: -122.68, weight: 2, pop: 705 },
  { id: 'pendleton', name: 'Pendleton', state: 'OR', lat: 45.67, lon: -118.79, weight: 1, pop: 12 },
  { id: 'medford', name: 'Medford', state: 'OR', lat: 42.33, lon: -122.87, weight: 1, pop: 30 },
  { id: 'sacramento', name: 'Sacramento', state: 'CA', lat: 38.58, lon: -121.49, weight: 2, pop: 280 },
  { id: 'san_francisco', name: 'San Francisco–Oakland', state: 'CA', lat: 37.79, lon: -122.33, weight: 3, pop: 2240 },
  { id: 'fresno', name: 'Fresno', state: 'CA', lat: 36.74, lon: -119.79, weight: 1, pop: 275 },
  { id: 'los_angeles', name: 'Los Angeles', state: 'CA', lat: 34.05, lon: -118.24, weight: 3, pop: 4370 },
  { id: 'san_diego', name: 'San Diego', state: 'CA', lat: 32.72, lon: -117.16, weight: 2, pop: 560 },
  { id: 'barstow', name: 'Barstow', state: 'CA', lat: 34.9, lon: -117.02, weight: 1, pop: 6 },
]

function withRegion(def: CityDef): City {
  const region = regionOfState(def.state)
  if (!region) throw new Error(`City ${def.id} has unknown state ${def.state}`)
  return { ...def, region }
}

export const CITIES: readonly City[] = DEFS.map(withRegion)

export const CITY_BY_ID: Readonly<Record<string, City>> = Object.fromEntries(
  CITIES.map((c) => [c.id, c]),
)

export function getCity(id: string): City {
  const c = CITY_BY_ID[id]
  if (!c) throw new Error(`Unknown city ${id}`)
  return c
}

export function citiesInRegion(region: RegionId): City[] {
  return CITIES.filter((c) => c.region === region)
}
