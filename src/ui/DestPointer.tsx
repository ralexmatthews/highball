import { useLayoutEffect, useRef } from "react";
import { getCity } from "../data/cities.ts";
import type { GameState } from "../engine/index.ts";
import { PLAYER_HEX, PLAYER_INK } from "../render/colors.ts";
import { destPointer } from "../render/destPointer.ts";
import { useGame } from "../store/gameStore.ts";
import { pointerTarget } from "./pointerTarget.ts";

// Pill pointing toward an off-screen destination. render/DestProjector.tsx places it each frame
// inside `.dest-area`; it stays hidden until then.
export function DestPointer({ game, tv }: { game: GameState; tv: boolean }) {
  const localPlayerId = useGame((s) => s.localPlayerId);
  const ref = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const target = pointerTarget(game, localPlayerId, tv);
  const city = target?.city ?? null;
  useLayoutEffect(() => {
    destPointer.el = ref.current;
    destPointer.area = area.current;
    destPointer.view = view.current;
    return () => {
      destPointer.el = null;
      destPointer.area = null;
      destPointer.view = null;
    };
  }, []);
  useLayoutEffect(() => {
    destPointer.city = city;
    return () => {
      destPointer.city = null;
    };
  }, [city]);
  const color = target?.player.color;
  return (
    <>
      <div ref={view} className="dest-view" aria-hidden />
      <div ref={area} className="dest-area" aria-hidden />
      <div
        ref={ref}
        className="dest-pointer"
        style={
          color
            ? { background: PLAYER_HEX[color], color: PLAYER_INK[color] }
            : undefined
        }
        aria-hidden
      >
        <span className="dest-pointer-arrow">➜</span>
        {city ? getCity(city).name : ""}
      </div>
    </>
  );
}
