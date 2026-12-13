import { useNet } from "../store/netStore.ts";
import { ClosedAction } from "./ConnectionBanner.tsx";
import { closedInfo } from "./connection.ts";

// Shown until the first room view arrives, or when the room can't be reached at all.
export function ConnectingScreen({ code }: { code: string }) {
  const connection = useNet((s) => s.connection);
  const closedReason = useNet((s) => s.closedReason);
  const tv = useNet((s) => s.route.kind === "tv");
  const leaveRoom = useNet((s) => s.leaveRoom);
  const info = connection === "closed" ? closedInfo(closedReason, tv) : null;
  return (
    <div className="menu">
      <div className="menu-card notice-card">
        {info ? (
          <>
            <p className="notice-main">{info.text}</p>
            <div className="row center">
              {info.action !== "menu" && <ClosedAction info={info} />}
              <button
                type="button"
                className="btn small ghost"
                onClick={leaveRoom}
              >
                Back to menu
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="notice-main">
              <span className="spinner dark" aria-hidden="true" />
              Connecting to <b className="code">{code}</b>…
            </p>
            <button
              type="button"
              className="btn small ghost"
              onClick={leaveRoom}
            >
              Back to menu
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function IncompatibleScreen() {
  const leaveRoom = useNet((s) => s.leaveRoom);
  return (
    <div className="menu">
      <div className="menu-card notice-card">
        <p className="notice-main">This game can't continue.</p>
        <p className="hint">
          It was started on an older version of Highball, and the board or rules
          have changed since. Start a new game from the menu.
        </p>
        <button type="button" className="btn primary" onClick={leaveRoom}>
          Back to menu
        </button>
      </div>
    </div>
  );
}
