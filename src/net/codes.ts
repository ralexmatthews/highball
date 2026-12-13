// Room codes are 4 letters without I or O so they're easy to read off a TV.
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const ROOM_CODE_LENGTH = 4;

export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z]/g, "");
}

export function isRoomCode(code: string): boolean {
  return (
    code.length === ROOM_CODE_LENGTH &&
    [...code].every((c) => ROOM_CODE_ALPHABET.includes(c))
  );
}

export function normalizeDigits(input: string): string {
  return input.replace(/\D/g, "");
}

// `rand` returns a float in [0, 1), so callers choose the randomness source.
export function randomRoomCode(rand: () => number): string {
  return pick(ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, rand);
}

export function randomDigits(n: number, rand: () => number): string {
  return pick("0123456789", n, rand);
}

function pick(alphabet: string, n: number, rand: () => number): string {
  let out = "";
  for (let i = 0; i < n; i++)
    out += alphabet[Math.floor(rand() * alphabet.length)] ?? alphabet[0];
  return out;
}
