import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { useGame } from "../store/gameStore.ts";
import { useNet } from "../store/netStore.ts";

// The board only renders when asked. Animations ask for their next frame themselves; anything that
// changes the scene from outside a frame (store updates, taps, HUD layout under the pointer pills)
// keeps frames coming for this long so effects and DOM overlays catch up.
const WAKE_MS = 600;

const WAKE_EVENTS = ["pointerdown", "pointerup", "wheel", "keydown"] as const;

export function FrameWake() {
  const invalidate = useThree((s) => s.invalidate);
  const until = useRef(0);
  useEffect(() => {
    const wake = () => {
      until.current = performance.now() + WAKE_MS;
      invalidate();
    };
    const unsubscribe = [useGame.subscribe(wake), useNet.subscribe(wake)];
    const opts = { capture: true, passive: true };
    for (const e of WAKE_EVENTS) window.addEventListener(e, wake, opts);
    wake();
    return () => {
      unsubscribe.forEach((u) => u());
      for (const e of WAKE_EVENTS) window.removeEventListener(e, wake, opts);
    };
  }, [invalidate]);
  useFrame(() => {
    if (performance.now() < until.current) invalidate();
  });
  return null;
}
