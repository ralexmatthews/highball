// The 3D board and its HUD. Loaded on its own, after the menu, so three.js never delays the
// menu, Join or Lobby screens.
import { Board } from "./render/Board.tsx";
import { Hud } from "./ui/Hud.tsx";
import { TvHud } from "./ui/TvHud.tsx";

export function GameView({ tv = false }: { tv?: boolean }) {
  return (
    <>
      <Board />
      {tv ? <TvHud /> : <Hud />}
    </>
  );
}
