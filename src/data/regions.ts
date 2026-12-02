export const REGION_IDS = [
  'northeast',
  'southeast',
  'greatlakes',
  'gulf',
  'heartland',
  'mountain',
  'pacific',
] as const

export type RegionId = (typeof REGION_IDS)[number]

export interface Region {
  id: RegionId
  name: string
  // Postal codes of the states in the region.
  states: readonly string[]
  // Board fill color.
  fill: string
}

export const REGIONS: Record<RegionId, Region> = {
  northeast: {
    id: 'northeast',
    name: 'Northeast',
    states: ['ME', 'NH', 'VT', 'MA', 'RI', 'CT', 'NY', 'NJ', 'PA', 'DE', 'MD', 'DC'],
    fill: '#f4b6c2',
  },
  southeast: {
    id: 'southeast',
    name: 'Southeast',
    states: ['VA', 'WV', 'NC', 'SC', 'GA', 'FL', 'KY', 'TN', 'AL'],
    fill: '#bfe0a8',
  },
  greatlakes: {
    id: 'greatlakes',
    name: 'Great Lakes',
    states: ['OH', 'MI', 'IN', 'IL', 'WI', 'MN'],
    fill: '#cbbbe9',
  },
  gulf: {
    id: 'gulf',
    name: 'Gulf',
    states: ['TX', 'LA', 'MS', 'AR', 'OK'],
    fill: '#f6d29a',
  },
  heartland: {
    id: 'heartland',
    name: 'Heartland',
    states: ['ND', 'SD', 'NE', 'KS', 'IA', 'MO'],
    fill: '#b9bde9',
  },
  mountain: {
    id: 'mountain',
    name: 'Mountain',
    states: ['MT', 'WY', 'CO', 'UT', 'NM', 'AZ', 'ID', 'NV'],
    fill: '#f4e78c',
  },
  pacific: {
    id: 'pacific',
    name: 'Pacific',
    states: ['WA', 'OR', 'CA'],
    fill: '#f5bf8a',
  },
}

export function regionOfState(postal: string): RegionId | null {
  for (const id of REGION_IDS) {
    if (REGIONS[id].states.includes(postal)) return id
  }
  return null
}
