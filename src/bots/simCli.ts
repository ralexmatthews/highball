/// <reference types="node" />
// Usage: pnpm sim [games=60] [players=4] [declareAmount=200000] [firstSeed=1]
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from "node:worker_threads";
import { simulate } from "./sim.ts";

interface Job {
  seeds: number[];
  players: number;
  declareAmount: number;
}

interface Result {
  turns: number;
  seats: { strategy: string; won: boolean; out: boolean; railroads: number }[];
}

function play(seed: number, job: Job): Result {
  const { state, turns, winner } = simulate(
    seed,
    job.players,
    job.declareAmount,
  );
  const owners = Object.values(state.owners);
  return {
    turns,
    seats: state.players.map((p) => ({
      strategy: p.strategy ?? "none",
      won: p.id === winner,
      out: p.out,
      railroads: owners.filter((o) => o === p.id).length,
    })),
  };
}

function runWorker(job: Job): Promise<Result[]> {
  return new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: job });
    w.once("message", resolve);
    w.once("error", reject);
  });
}

async function main() {
  const [games = 60, players = 4, declareAmount = 200_000, first = 1] =
    process.argv.slice(2).map(Number);
  const count = Math.min(games, Math.max(1, availableParallelism() - 2));
  const jobs = Array.from({ length: count }, (_, w): Job => {
    const seeds = [];
    for (let i = w; i < games; i += count) seeds.push(first + i);
    return { seeds, players, declareAmount };
  });
  const results = (await Promise.all(jobs.map(runWorker))).flat();

  const table: Record<
    string,
    { games: number; "win %": number; railroads: number; bankrupt: number }
  > = {};
  const seats = results.flatMap((r) => r.seats);
  for (const strategy of [...new Set(seats.map((s) => s.strategy))].sort()) {
    const mine = seats.filter((s) => s.strategy === strategy);
    const share = (n: number) => Math.round((n / mine.length) * 10) / 10;
    table[strategy] = {
      games: mine.length,
      "win %": share(100 * mine.filter((s) => s.won).length),
      railroads: share(mine.reduce((n, s) => n + s.railroads, 0)),
      bankrupt: mine.filter((s) => s.out).length,
    };
  }
  const turns = results.reduce((n, r) => n + r.turns, 0) / results.length;
  console.log(
    `${results.length} games, avg ${turns.toFixed(0)} turns, an even share is ${(100 / players).toFixed(0)}%`,
  );
  console.table(table);
}

if (isMainThread) await main();
else {
  const job = workerData as Job;
  parentPort?.postMessage(job.seeds.map((seed) => play(seed, job)));
}
