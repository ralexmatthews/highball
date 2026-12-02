import type { TrainKind } from "../engine/index.ts";

const PATHS: Record<TrainKind, string> = {
  freight:
    "M2 20 L30 20 L30 15 L28 12 L26 12 L26 7 L23 7 L23 11 L13 11 L13 5 L3 5 L3 7 L2 7 Z",
  express:
    "M1 20 L31 20 L31 15 L29 12 L27 12 L27 7 L24 7 L24 11 L17 11 L17 5 L9 5 L9 10 L1 10 Z",
  superchief: "M1 20 L29 20 L31 18 L31 14 L27 8 L24 6 L3 6 L1 8 Z",
};

export function TokenIcon({
  color,
  train = "freight",
}: {
  color: string;
  train?: TrainKind;
}) {
  return (
    <svg viewBox="0 0 32 24" className="token-icon" aria-hidden="true">
      <path
        d={PATHS[train]}
        transform="translate(1.2 1.6)"
        fill="rgba(0,0,0,0.35)"
      />
      <path
        d={PATHS[train]}
        fill={color}
        stroke="rgba(0,0,0,0.55)"
        strokeWidth="0.8"
      />
    </svg>
  );
}
