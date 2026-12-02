/// <reference types="node" />
// Usage: pnpm sim [games=10] [players=4] [declareAmount=200000]
import { simulate } from "./sim.ts";

const [games = "10", players = "4", amount = "200000"] = process.argv.slice(2);
const wins = new Map<string, number>();
let turns = 0;
for (let seed = 1; seed <= Number(games); seed++) {
  const r = simulate(seed, Number(players), Number(amount));
  const w = r.state.players.find((p) => p.id === r.winner);
  const name = w?.name ?? "none";
  wins.set(name, (wins.get(name) ?? 0) + 1);
  turns += r.turns;
  const out = r.state.players.filter((p) => p.out).length;
  console.log(`seed ${seed}: ${name} in ${r.turns} turns, ${out} bankrupt`);
}
console.log(
  `avg turns ${(turns / Number(games)).toFixed(1)}`,
  Object.fromEntries(wins),
);
