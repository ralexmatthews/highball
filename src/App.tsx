import { useEffect, useState } from "react";
import { Board } from "./render/Board.tsx";
import { useGame } from "./store/gameStore.ts";
import { Hud } from "./ui/Hud.tsx";
import { Menu } from "./ui/Menu.tsx";

function usePortrait(): boolean {
  const query = "(orientation: portrait) and (max-width: 820px)";
  const [portrait, setPortrait] = useState(
    () => window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setPortrait(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return portrait;
}

function RotateOverlay() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="rotate">
      <div className="rotate-icon">⟳</div>
      <p>Turn your phone sideways to play.</p>
      <button
        type="button"
        className="btn ghost"
        onClick={() => setDismissed(true)}
      >
        Continue anyway
      </button>
    </div>
  );
}

export function App() {
  const screen = useGame((s) => s.screen);
  const portrait = usePortrait();
  return (
    <div className="app">
      {screen === "game" ? (
        <>
          <Board />
          <Hud />
        </>
      ) : (
        <Menu />
      )}
      {portrait && <RotateOverlay />}
    </div>
  );
}
