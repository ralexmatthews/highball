// Hand-drawn track, edited in the map editor (editor.html) and saved to track.json.
// Coordinates are map units in the same Albers frame as the cities (975×610).

// "dot" is a space a train moves onto. "crossing" is where lines meet between dots: trains may
// switch lines there, but it isn't a space.
export type DotKind = "dot" | "crossing";

export interface TrackDot {
  id: number;
  x: number;
  y: number;
  kind: DotKind;
}

// A city name or a dot id.
export type NodeRef = string | number;

export interface TrackData {
  dots: TrackDot[];
  // Railroad id → paths. Each consecutive pair in a path is one link of track.
  railroads: Record<string, NodeRef[][]>;
}

export const EMPTY_TRACK: TrackData = { dots: [], railroads: {} };

// Checks the shape of loaded JSON. References to unknown cities or dots are caught by buildBoard.
export function parseTrack(raw: unknown): TrackData {
  const fail = (why: string): never => {
    throw new Error(`track.json: ${why}`);
  };
  if (typeof raw !== "object" || raw === null) return fail("not an object");
  const { dots, railroads } = raw as Record<string, unknown>;
  if (!Array.isArray(dots)) return fail("dots must be an array");
  for (const d of dots) {
    const { id, x, y, kind } = (d ?? {}) as Record<string, unknown>;
    if (
      typeof id !== "number" ||
      typeof x !== "number" ||
      typeof y !== "number" ||
      (kind !== "dot" && kind !== "crossing")
    )
      fail(`bad dot ${JSON.stringify(d)}`);
  }
  if (typeof railroads !== "object" || railroads === null)
    return fail("railroads must be an object");
  for (const [id, paths] of Object.entries(railroads)) {
    if (
      !Array.isArray(paths) ||
      !paths.every(
        (p) =>
          Array.isArray(p) &&
          p.every((r) => typeof r === "string" || typeof r === "number"),
      )
    )
      fail(`bad paths for ${id}`);
  }
  return raw as TrackData;
}

// Stable, diff-friendly JSON: one dot or path per line.
export function formatTrack(t: TrackData): string {
  const dots = [...t.dots]
    .sort((a, b) => a.id - b.id)
    .map((d) => `    ${JSON.stringify(d)}`);
  const kept = (id: string) =>
    (t.railroads[id] ?? []).filter((p) => p.length >= 2);
  const roads = Object.keys(t.railroads)
    .sort()
    .filter((id) => kept(id).length > 0)
    .map((id) => {
      const paths = kept(id).map((p) => `      ${JSON.stringify(p)}`);
      return `    ${JSON.stringify(id)}: [\n${paths.join(",\n")}\n    ]`;
    });
  const block = (lines: string[], open: string, close: string) =>
    lines.length ? `${open}\n${lines.join(",\n")}\n  ${close}` : open + close;
  return `{\n  "dots": ${block(dots, "[", "]")},\n  "railroads": ${block(roads, "{", "}")}\n}\n`;
}
