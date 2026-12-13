import { readFileSync } from "node:fs";
import { join } from "node:path";

// Clients compare this with their own build to know when to reload.
export function readBuildId(distDir: string): string {
  try {
    return readFileSync(join(distDir, "build-id.txt"), "utf8").trim() || "dev";
  } catch {
    return "dev";
  }
}
