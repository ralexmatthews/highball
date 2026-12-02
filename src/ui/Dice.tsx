import { useEffect, useState } from "react";
import type { RollRecord } from "../engine/index.ts";

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 26],
    [72, 26],
    [28, 50],
    [72, 50],
    [28, 74],
    [72, 74],
  ],
};

function Die({
  value,
  red,
  rolling,
}: {
  value: number;
  red?: boolean;
  rolling: boolean;
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={`die ${red ? "red" : ""} ${rolling ? "rolling" : ""}`}
    >
      <rect x="4" y="4" width="92" height="92" rx="18" />
      {(PIPS[value] ?? []).map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="9" />
      ))}
    </svg>
  );
}

export function Dice({ roll }: { roll: RollRecord | null }) {
  const seq = roll?.seq ?? 0;
  const [settled, setSettled] = useState(seq);
  const [faces, setFaces] = useState<number[]>([1, 1, 1]);
  const rolling = seq !== settled;

  useEffect(() => {
    const spin = setInterval(() => {
      setFaces([0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6)));
    }, 60);
    const stop = setTimeout(() => setSettled(seq), 420);
    return () => {
      clearInterval(spin);
      clearTimeout(stop);
    };
  }, [seq]);

  if (!roll) return null;
  const show = (i: number, v: number) => (rolling ? (faces[i] ?? v) : v);
  return (
    <div className="dice">
      {roll.white && (
        <>
          <Die value={show(0, roll.white[0])} rolling={rolling} />
          <Die value={show(1, roll.white[1])} rolling={rolling} />
        </>
      )}
      {roll.red !== null && (
        <Die value={show(2, roll.red)} red rolling={rolling} />
      )}
    </div>
  );
}
