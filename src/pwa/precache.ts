const SKIPPED = new Set(["build-id.txt", "sw.js"]);

// Both lists are file paths relative to the build output.
export function precacheList(
  bundled: readonly string[],
  publicFiles: readonly string[],
): string[] {
  return [...bundled, ...publicFiles]
    .filter((file) => !SKIPPED.has(file) && !file.endsWith(".map"))
    .map((file) => (file === "index.html" ? "/" : `/${file}`))
    .sort();
}
