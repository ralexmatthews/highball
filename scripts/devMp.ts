// Runs the multiplayer server and Vite together: `pnpm dev:mp`.
// Vite listens on all interfaces so phones on the LAN can join.
import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";

// Not PORT: launchers set that for the web port.
const port = process.env.MP_SERVER_PORT ?? "8787";
const env = { ...process.env, FORCE_COLOR: process.env.FORCE_COLOR ?? "1" };

const children: ChildProcess[] = [];
let exiting = false;

function run(
  label: string,
  cmd: string,
  args: string[],
  extraEnv: NodeJS.ProcessEnv,
  stdin: "inherit" | "ignore",
) {
  const child = spawn(cmd, args, {
    env: { ...env, ...extraEnv },
    stdio: [stdin, "pipe", "pipe"],
  });
  const prefix = `[${label}] `;
  for (const [stream, out] of [
    [child.stdout, process.stdout],
    [child.stderr, process.stderr],
  ] as const) {
    if (!stream) continue;
    createInterface({ input: stream }).on("line", (line) =>
      out.write(prefix + line + "\n"),
    );
  }
  child.on("exit", (code, signal) => {
    console.log(`${prefix}exited (${signal ?? code})`);
    shutdown(code ?? 1);
  });
  children.push(child);
}

function shutdown(code: number) {
  if (exiting) return;
  exiting = true;
  for (const c of children)
    if (c.exitCode === null && c.signalCode === null) c.kill("SIGTERM");
  // Give children a moment to flush, then go.
  setTimeout(() => process.exit(code), 3000).unref();
  const pending = children.filter(
    (c) => c.exitCode === null && c.signalCode === null,
  );
  let left = pending.length;
  if (left === 0) process.exit(code);
  for (const c of pending) {
    c.once("exit", () => {
      if (--left === 0) process.exit(code);
    });
  }
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => shutdown(0));
}

run(
  "server",
  process.execPath,
  ["--watch", "server/index.ts"],
  { PORT: port },
  "ignore",
);
run(
  "web",
  "pnpm",
  // Extra CLI args go to Vite, e.g. `pnpm dev:mp --bypass-lock` alongside `pnpm dev`.
  [
    "exec",
    "vite",
    "--port",
    "5180",
    "--strictPort",
    "--host",
    ...process.argv.slice(2),
  ],
  {
    MP_SERVER_PORT: port,
  },
  "inherit",
);
