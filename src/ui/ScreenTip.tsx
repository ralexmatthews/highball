import { useState, useSyncExternalStore } from "react";
import { CloseIcon, ShareIcon } from "./icons.tsx";
import { canFullscreen, screenOffer, type ScreenEnv } from "./screenMode.ts";
import { SwitchRow } from "./Settings.tsx";

type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

const TIP_KEY = "highball.screenTip.v1";
const DISPLAY_MODES = [
  "(display-mode: standalone)",
  "(display-mode: fullscreen)",
];

const webkitDoc = () => document as WebkitDocument;
const matches = (q: string) => window.matchMedia(q).matches;

function fullscreenElement(): Element | null {
  return (
    document.fullscreenElement ?? webkitDoc().webkitFullscreenElement ?? null
  );
}

function readEnv(): ScreenEnv {
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return {
    userAgent: navigator.userAgent,
    // An installed fullscreen app also matches display-mode: fullscreen, but has no fullscreen element.
    installed:
      standalone ||
      matches("(display-mode: standalone)") ||
      (matches("(display-mode: fullscreen)") && !fullscreenElement()),
    fullscreenApi:
      document.fullscreenEnabled === true ||
      webkitDoc().webkitFullscreenEnabled === true,
    coarsePointer: matches("(pointer: coarse)"),
  };
}

function subscribe(onChange: () => void): () => void {
  const events = ["fullscreenchange", "webkitfullscreenchange"];
  for (const e of events) document.addEventListener(e, onChange);
  const queries = DISPLAY_MODES.map((q) => window.matchMedia(q));
  for (const mq of queries) mq.addEventListener("change", onChange);
  return () => {
    for (const e of events) document.removeEventListener(e, onChange);
    for (const mq of queries) mq.removeEventListener("change", onChange);
  };
}

function useFullscreen(): boolean {
  return useSyncExternalStore(subscribe, () => fullscreenElement() !== null);
}

// Must run inside a tap handler: browsers only allow full screen on a user gesture.
function setFullscreen(on: boolean): void {
  const run = async () => {
    if (on) {
      const el = document.documentElement as WebkitElement;
      if (typeof el.requestFullscreen === "function")
        await el.requestFullscreen({ navigationUI: "hide" });
      else await el.webkitRequestFullscreen?.();
    } else if (fullscreenElement()) {
      if (typeof document.exitFullscreen === "function")
        await document.exitFullscreen();
      else await webkitDoc().webkitExitFullscreen?.();
    }
  };
  run().catch(() => {});
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(TIP_KEY) === "dismissed";
  } catch {
    return false;
  }
}

function writeDismissed(): void {
  try {
    localStorage.setItem(TIP_KEY, "dismissed");
  } catch {
    // Private mode can refuse storage; the tip just comes back next time.
  }
}

// Nudges phone players out of the browser chrome: Add to Home Screen on iPhone,
// the Fullscreen API everywhere else that has it.
export function ScreenTip({ beforeJoin = false }: { beforeJoin?: boolean }) {
  const offer = useSyncExternalStore(subscribe, () => screenOffer(readEnv()));
  const fullscreen = useFullscreen();
  const [dismissed, setDismissed] = useState(readDismissed);
  if (!offer || dismissed || fullscreen) return null;
  return (
    <div className="screen-tip">
      {offer === "install" ? (
        <p>
          <b>Play full screen:</b> tap <ShareIcon /> Share (it may be under
          •••), then <b>Add to Home Screen</b>. Open Highball from your home
          screen.
          {beforeJoin && " Do this before you join."}
        </p>
      ) : (
        <>
          <p>
            <b>Play full screen</b> to hide the browser bars.
          </p>
          <button
            type="button"
            className="btn small"
            onClick={() => setFullscreen(true)}
          >
            Full screen
          </button>
        </>
      )}
      <button
        type="button"
        className="btn small ghost"
        aria-label="Hide this tip"
        onClick={() => {
          writeDismissed();
          setDismissed(true);
        }}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

export function FullscreenField() {
  const supported = useSyncExternalStore(subscribe, () =>
    canFullscreen(readEnv()),
  );
  const on = useFullscreen();
  if (!supported && !on) return null;
  return (
    <SwitchRow
      title="Full screen"
      desc="Hide the browser's bars and give the board the whole screen."
      on={on}
      set={setFullscreen}
    />
  );
}
