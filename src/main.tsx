import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App.tsx";
import { useGame } from "./store/gameStore.ts";
import { useNet } from "./store/netStore.ts";

if (import.meta.env.DEV) {
  // Dev hooks for poking at state from the console. `__net` belongs to the net client.
  Object.assign(window, { __game: useGame, __netStore: useNet });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
