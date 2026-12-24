import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App.tsx";
import { registerServiceWorker } from "./pwa/register.ts";
import { useGame } from "./store/gameStore.ts";
import { useNet } from "./store/netStore.ts";

if (import.meta.env.DEV) {
  // Dev hooks for poking at state from the console. `__net` belongs to the net client.
  Object.assign(window, { __game: useGame, __netStore: useNet });
}

if (import.meta.env.PROD) {
  window.addEventListener(
    "load",
    () => void registerServiceWorker(navigator.serviceWorker),
  );
}

// iOS Safari can leave the page scrolled after a rotation, showing a strip of background.
const unscroll = () => {
  if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
};
window.addEventListener("resize", unscroll);
window.visualViewport?.addEventListener("resize", unscroll);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
