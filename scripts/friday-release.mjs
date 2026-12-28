import { readFile } from "node:fs/promises";
import { isMain } from "../src/is-main.mjs";
import { mean, quantile } from "./policy/statistics.mjs";
import recipe from "../public/cracktro/studies/friday-release.json" with { type: "json" };

const metrics = ["customerMinutes", "unattended", "authorizationMinutes", "pending", "backlogGrowth",
  "monday", "mondayDrift", "unreleased", "deferredFixes", "humanHours", "overtime", "interruptions",
  "recoveryDebt", "deskMinutes", "deployments", "batchSize", "uncontained", "unrecovered", "falseHolds"];

function tails(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length < 100) return { p95: null, p99: null, cvar95: null };
  const mass = sorted.length * .05;
  const full = Math.floor(mass), fraction = mass - full;
  const upper = sorted.slice(sorted.length - full).reduce((sum, x) => sum + x, 0);
  return { p95: quantile(sorted, .95), p99: sorted.length >= 1000 ? quantile(sorted, .99) : null,
    cvar95: (upper + fraction * (sorted[sorted.length - full - 1] ?? 0)) / mass };
}

// Keep seed blocks intact; do not treat incidents within an enterprise as independent trials.
/** @param {{ steps: number, seeds: number[], arms: Record<string, { policy: string }> }} design */
export function summarizeFriday(rows, design = recipe) {
  const arms = Object.keys(design.arms), seen = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.arm, row.seed]);
    if (!arms.includes(row.arm) || !design.seeds.includes(row.seed) || row.position?.step !== design.steps ||
        JSON.stringify(row.config) !== JSON.stringify(design.arms[row.arm]) || seen.has(key))
      throw new Error(`Unexpected or duplicate Friday observation: ${key}`);
    if (metrics.some(metric => !Number.isFinite(row.state?.[metric])))
      throw new Error(`Missing Friday observation: ${key}`);
    seen.set(key, row.state);
  }
  if (seen.size !== arms.length * design.seeds.length) throw new Error("Missing matched Friday observations");
  if (!arms.includes("Continuous")) throw new Error("Missing continuous reference arm");
  const states = arm => design.seeds.map(seed => seen.get(JSON.stringify([arm, seed])));
  const reference = states("Continuous");
  return {
    kind: "exploratory synthetic comparison",
    units: "One independent seed is one enterprise block; differences are arm minus continuous.",
    tailLimit: "p95 and CVaR95 require at least 100 blocks; p99 requires at least 1000.",
    blocks: design.seeds.length,
    arms: Object.fromEntries(arms.map(arm => {
      const sample = states(arm);
      return [arm, Object.fromEntries(metrics.map(metric => {
        const values = sample.map(state => state[metric]);
        const differences = values.map((value, i) => value - reference[i][metric]);
        return [metric, { mean: mean(values), pairedDifference: mean(differences), ...tails(values) }];
      }))];
    })),
  };
}

if (isMain(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error("Usage: node scripts/friday-release.mjs observations.jsonl");
  const text = await readFile(process.argv[2], "utf8");
  const rows = text.trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
  console.log(JSON.stringify(summarizeFriday(rows), null, 2));
}
