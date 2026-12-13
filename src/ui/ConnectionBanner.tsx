import { useEffect } from "react";
import { useNet } from "../store/netStore.ts";
import { closedInfo, type Closed } from "./connection.ts";

export function ClosedAction({ info }: { info: Closed }) {
  const leaveRoom = useNet((s) => s.leaveRoom);
  const resume = useNet((s) => s.resume);
  switch (info.action) {
    case "resume":
      return (
        <button type="button" className="btn primary small" onClick={resume}>
          Use this device
        </button>
      );
    case "retry":
      return (
        <button
          type="button"
          className="btn primary small"
          onClick={() => {
            const st = useNet.getState();
            st.openRoom(st.route);
          }}
        >
          Try again
        </button>
      );
    case "reload":
      return (
        <button
          type="button"
          className="btn primary small"
          onClick={() => location.reload()}
        >
          Reload
        </button>
      );
    case "menu":
      return (
        <button type="button" className="btn small" onClick={leaveRoom}>
          Back to menu
        </button>
      );
  }
}

// Shown on every online screen whenever the connection isn't healthy.
export function ConnectionBanner() {
  const connection = useNet((s) => s.connection);
  const closedReason = useNet((s) => s.closedReason);
  const tv = useNet((s) => s.route.kind === "tv");
  // Without a room the full-screen connecting/closed notice says it already.
  const hasRoom = useNet((s) => s.room !== null);
  if (!hasRoom || connection === "open" || connection === "idle") return null;
  if (connection === "closed") {
    const info = closedInfo(closedReason, tv);
    return (
      <div className="conn-banner closed" role="alert">
        <span>{info.text}</span>
        <ClosedAction info={info} />
      </div>
    );
  }
  return (
    <div className="conn-banner" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>
        {connection === "connecting" ? "Connecting…" : "Reconnecting…"}
      </span>
    </div>
  );
}

// Server rejections, e.g. a color someone else just took.
export function NetErrorToast() {
  const error = useNet((s) => s.lastError);
  const clear = useNet((s) => s.clearError);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(clear, 3500);
    return () => clearTimeout(t);
  }, [error, clear]);
  if (!error) return null;
  return (
    <div className="error-toast net" role="alert">
      {error.message}
    </div>
  );
}
