// Seeded PRNG (mulberry32). State is a plain number so it can live in GameState and be serialized.
export type RngState = number;

export function nextFloat(state: RngState): [value: number, next: RngState] {
  let t = (state + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export function rollDie(
  state: RngState,
  sides = 6,
): [value: number, next: RngState] {
  const [f, next] = nextFloat(state);
  return [1 + Math.floor(f * sides), next];
}
