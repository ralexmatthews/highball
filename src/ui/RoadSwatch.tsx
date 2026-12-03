import type { Railroad } from "../data/board.ts";

function Pattern({
  road,
  xs,
  flip = false,
}: {
  road: Railroad;
  xs: [number, number, number];
  flip?: boolean;
}) {
  const c = road.color;
  const [x0, , x2] = xs;
  if (road.pattern === "solid")
    return <rect x={x0 - 3} y="3.5" width={x2 - x0 + 6} height="3" fill={c} />;
  if (road.pattern === "squares")
    return xs.map((x) => (
      <rect key={x} x={x - 2.5} y="2.5" width="5" height="5" fill={c} />
    ));
  if (road.pattern === "dots")
    return xs.map((x) => <circle key={x} cx={x} cy="5" r="2.6" fill={c} />);
  const d = flip ? -1 : 1;
  return xs.map((x) => (
    <polyline
      key={x}
      points={`${x - 1.75 * d},1.5 ${x + 1.75 * d},5 ${x - 1.75 * d},8.5`}
      fill="none"
      stroke={c}
      strokeWidth="2"
    />
  ));
}

// A short sample of the railroad's line, matching the board. With `angle` (radians, screen
// space), it is drawn pointing that way with an arrowhead on the leading end.
export function RoadSwatch({
  road,
  angle,
}: {
  road: Railroad;
  angle?: number;
}) {
  if (angle === undefined)
    return (
      <svg className="road-swatch" viewBox="0 0 24 10" aria-hidden="true">
        <Pattern road={road} xs={[4, 12, 20]} />
      </svg>
    );
  // Board chevrons point east (or south on a due-north line), whichever way you travel.
  const ux = Math.cos(angle);
  const flip = ux < -1e-6 || (Math.abs(ux) <= 1e-6 && Math.sin(angle) < 0);
  return (
    <svg className="road-swatch dir" viewBox="-14 -14 28 28" aria-hidden="true">
      <g transform={`rotate(${(angle * 180) / Math.PI})`}>
        <g transform="translate(-14 -5)">
          <Pattern road={road} xs={[5, 11.5, 18]} flip={flip} />
        </g>
        <polygon points="7,-4.5 13,0 7,4.5" fill={road.color} />
      </g>
    </svg>
  );
}
