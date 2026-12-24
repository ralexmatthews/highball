// What this device can do to hide the browser's own toolbars.
export type ScreenEnv = {
  userAgent: string;
  // Opened from the home screen / an installed app rather than a browser tab.
  installed: boolean;
  // The Fullscreen API reports itself enabled.
  fullscreenApi: boolean;
  // Touch-first device (phone or tablet), where the toolbars actually cost space.
  coarsePointer: boolean;
};

export type ScreenOffer = "install" | "fullscreen" | null;

export function isIPhone(userAgent: string): boolean {
  return /\b(iPhone|iPod)\b/.test(userAgent);
}

// The tip to show on a touch device still inside a browser tab.
export function screenOffer(env: ScreenEnv): ScreenOffer {
  if (env.installed || !env.coarsePointer) return null;
  // iPhone Safari only takes videos full screen, and has shipped builds that report the
  // API as enabled when it isn't, so check for iPhones first.
  if (isIPhone(env.userAgent)) return "install";
  return env.fullscreenApi ? "fullscreen" : null;
}
