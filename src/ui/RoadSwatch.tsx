import type { Railroad } from "../data/board.ts";

// A short sample of the railroad's line, matching the board.
export function RoadSwatch({ road }: { road: Railroad }) {
  const c = road.color;
  return (
    <svg className="road-swatch" viewBox="0 0 24 10" aria-hidden="true">
      {road.pattern === "solid" && (
        <rect x="1" y="3.5" width="22" height="3" fill={c} />
      )}
      {road.pattern === "squares" &&
        [2, 9, 16].map((x) => (
          <rect key={x} x={x} y="2.5" width="5" height="5" fill={c} />
        ))}
      {road.pattern === "dots" &&
        [4, 12, 20].map((x) => (
          <circle key={x} cx={x} cy="5" r="2.6" fill={c} />
        ))}
      {road.pattern === "chevrons" &&
        [5, 13, 21].map((x) => (
          <polyline
            key={x}
            points={`${x - 3.5},1.5 ${x},5 ${x - 3.5},8.5`}
            fill="none"
            stroke={c}
            strokeWidth="2"
          />
        ))}
    </svg>
  );
}
