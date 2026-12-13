import type { Railroad } from "../data/board.ts";
import { PLAYER_HEX } from "../render/colors.ts";
import { useGame } from "../store/gameStore.ts";

const CASING = "#2a2119";

// The owner's color when the board is drawing this railroad as theirs, else null.
function useOwnerColor(railroad: string): string | null {
  return useGame((s) => {
    if (!s.prefs.showOwners || !s.game) return null;
    const owner = s.game.owners[railroad];
    const p = owner ? s.game.players.find((pl) => pl.id === owner) : undefined;
    return p ? PLAYER_HEX[p.color] : null;
  });
}

function Pattern({
  road,
  xs,
  owned,
  flip = false,
}: {
  road: Railroad;
  xs: [number, number, number];
  owned: string | null;
  flip?: boolean;
}) {
  const c = road.color;
  const [x0, , x2] = xs;
  if (owned)
    return (
      <>
        <rect
          x={x0 - 4}
          y="1.5"
          width={x2 - x0 + 8}
          height="7"
          rx="3.5"
          fill={CASING}
        />
        <rect
          x={x0 - 3}
          y="2.5"
          width={x2 - x0 + 6}
          height="5"
          rx="2.5"
          fill={owned}
        />
      </>
    );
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

// A short sample of the railroad's line, matching the board, including the owner's solid
// line when railroads are colored by owner (`native` keeps the railroad's own pattern). With
// `angle` (radians, screen space), it points that way with an arrowhead on the leading end.
export function RoadSwatch({
  road,
  angle,
  native = false,
}: {
  road: Railroad;
  angle?: number;
  native?: boolean;
}) {
  const ownerColor = useOwnerColor(road.id);
  const owned = native ? null : ownerColor;
  if (angle === undefined)
    return (
      <svg className="road-swatch" viewBox="0 0 24 10" aria-hidden="true">
        <Pattern road={road} xs={[4, 12, 20]} owned={owned} />
      </svg>
    );
  // Board chevrons point east (or south on a due-north line), whichever way you travel.
  const ux = Math.cos(angle);
  const flip = ux < -1e-6 || (Math.abs(ux) <= 1e-6 && Math.sin(angle) < 0);
  return (
    <svg className="road-swatch dir" viewBox="-14 -14 28 28" aria-hidden="true">
      <g transform={`rotate(${(angle * 180) / Math.PI})`}>
        <g transform="translate(-14 -5)">
          <Pattern road={road} xs={[5, 11.5, 18]} owned={owned} flip={flip} />
        </g>
        {owned && (
          <polygon
            points="6,-6.5 14.5,0 6,6.5"
            fill={CASING}
            stroke={CASING}
            strokeLinejoin="round"
          />
        )}
        <polygon points="7,-4.5 13,0 7,4.5" fill={owned ?? road.color} />
      </g>
    </svg>
  );
}
