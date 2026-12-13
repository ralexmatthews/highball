import { useEffect, useState } from "react";
import { Board } from "./render/Board.tsx";
import { useGame } from "./store/gameStore.ts";
import { initNet, useNet } from "./store/netStore.ts";
import { ConnectionBanner, NetErrorToast } from "./ui/ConnectionBanner.tsx";
import { useWakeLock } from "./ui/hooks.ts";
import { Hud } from "./ui/Hud.tsx";
import { Join } from "./ui/Join.tsx";
import { Lobby, SeatLobby, TvWaiting } from "./ui/Lobby.tsx";
import { Menu } from "./ui/Menu.tsx";
import { ConnectingScreen, IncompatibleScreen } from "./ui/NetScreens.tsx";
import { TvHud } from "./ui/TvHud.tsx";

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

function LocalScreen() {
  const screen = useGame((s) => s.screen);
  return screen === "game" ? (
    <>
      <Board />
      <Hud />
    </>
  ) : (
    <Menu />
  );
}

// A phone playing one seat.
function SeatScreen({ code }: { code: string }) {
  const room = useNet((s) => s.room);
  const connection = useNet((s) => s.connection);
  const closedReason = useNet((s) => s.closedReason);
  const inGame =
    !!room?.you && (room.status === "playing" || room.status === "over");
  useWakeLock(inGame);
  if (!room)
    return connection === "closed" && closedReason === "no_room" ? (
      <Join />
    ) : (
      <ConnectingScreen code={code} />
    );
  if (room.status === "incompatible") return <IncompatibleScreen />;
  if (!room.you) return <Join />;
  if (room.status === "lobby") return <SeatLobby room={room} />;
  return (
    <>
      <Board />
      <Hud />
    </>
  );
}

// The host device or a spectator: lobby, then the board on its own.
function TvScreen({ code }: { code: string }) {
  const room = useNet((s) => s.room);
  const role = useNet((s) => s.role);
  useWakeLock(true);
  if (!room) return <ConnectingScreen code={code} />;
  if (room.status === "incompatible") return <IncompatibleScreen />;
  if (room.status === "lobby")
    return role === "host" ? <Lobby room={room} /> : <TvWaiting room={room} />;
  return (
    <>
      <Board />
      <TvHud />
    </>
  );
}

export function App() {
  const route = useNet((s) => s.route);
  const portrait = usePortrait();
  useEffect(() => initNet(), []);
  const tv = route.kind === "tv";
  return (
    <div className={`app ${tv ? "tv" : ""}`}>
      {route.kind === "local" ? (
        <LocalScreen />
      ) : route.kind === "seat" ? (
        <SeatScreen code={route.code} />
      ) : (
        <TvScreen code={route.code} />
      )}
      {route.kind !== "local" && (
        <>
          <ConnectionBanner />
          <NetErrorToast />
        </>
      )}
      {portrait && !tv && <RotateOverlay />}
    </div>
  );
}
