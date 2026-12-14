import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { archive, measure, saveExperiment, unpack } from "./experiments.mjs";
import { contrast, scorecard } from "./playbook-study.mjs";
import { summarize } from "./production-study.mjs";
import defects from "../src/engine/playbooks/defects.json" with { type: "json" };

const coverage = Object.fromEntries(Object.keys(defects.profiles).map(type => [type, { reach: 90, assertion: 90 }]));
const workloads = {
  standard: {},
  constrained: { weeklyCoins: 80 },
  expanded: { weeklyCoins: 350 },
  delayed: { delayedReviewers: true },
  "slow-ci": { buildMinutes: 20, flakePercent: 50 },
  "two-reviewers": { requiredReviewers: 2 },
  "fixed-scope": { fixed: true },
  "no-meetings": { meetings: [] },
  "high-conflict": { conflictPercent: 60 },
  "no-briefing": { briefPercent: 0 },
};
const priorities = [5, 12, 16];
const pairs = 128;

function policies(workload, reviewPriority) {
  assert(Object.hasOwn(workloads, workload) && priorities.includes(reviewPriority), "Unknown workload or review priority");
  const common = { weeklyCoins: 140, reviewCoins: 1, reviewPriority, coverage, ...workloads[workload] };
  return { developers: { ...common, agents: false }, mixed: { ...common, agents: true } };
}

// Prefer the least sampled pairing, rotating ties even if nobody has
// incorporated the last scheduled artifact into the archive yet.
export function nextScenario(records, rotation) {
  const candidates = Object.keys(workloads).flatMap(workload => priorities.map(priority =>
    ({ workload, priority, policies: policies(workload, priority), pairs: 0 })));
  for (const record of records) {
    const match = candidates.find(c => isDeepStrictEqual(record.policies, c.policies));
    if (match) match.pairs += record.seeds.length;
  }
  const minimum = Math.min(...candidates.map(c => c.pairs));
  const tied = candidates.filter(c => c.pairs === minimum);
  return tied[rotation % tied.length];
}

export function recipe(date, batch, workload, priority) {
  assert(/^\d{4}-\d\d-\d\d$/.test(date) && /^[a-z0-9]+$/.test(batch), "Expected a date and alphanumeric batch");
  const id = `${date}-delegation-${workload}-p${priority}-${batch}`;
  return { id, question: `What changes when developers can delegate new issues (${workload}, review priority ${priority})?`,
    policies: policies(workload, priority), reference: "developers",
    seeds: Array.from({ length: pairs }, (_, i) => `${id}-${i}`) };
}

const format = n => n == null ? "n/a" : n.toFixed(2);
export function mergeInterval(developers, mixed) {
  assert.equal(developers.length, pairs);
  assert.deepEqual(developers.map(r => r.seed), mixed.map(r => r.seed));
  const { mean, sd } = summarize(mixed.map((row, i) => row.metrics.merges - developers[i].metrics.merges));
  if (sd === 0) return { mean, sd, lower: null, upper: null };
  // Two-sided alpha .05 / 10, t(.9975, 127 df). See spec/experiments/README.md.
  const margin = 2.85690522 * sd / Math.sqrt(pairs);
  return { mean, sd, lower: mean - margin, upper: mean + margin };
}

export function summarizeDelegation(record) {
  const { developers, mixed } = unpack(record);
  assert(developers.every(r => r.metrics.calls === 0), "Unexpected agent call without delegation");
  const before = scorecard(developers), after = scorecard(mixed);
  const effects = contrast(developers, mixed);
  const { mean, sd, lower, upper } = mergeInterval(developers, mixed);
  const interval = sd === 0 ? "CI unavailable: no observed variation" : `99.5% CI ${format(lower)} to ${format(upper)}`;
  const finding = `Mixed minus developers: ${format(mean)} merges/week (${interval}), ` +
    `${format(effects.unsubmitted.delta)} unsubmitted issues, ${format(effects.escapesPer100.delta)} escapes/100 merges.`;
  const lines = [`## ${record.question}`, "", `${pairs} paired synthetic weeks at \`${record.commit}\`. ` +
    "Both arms start with the same existing PRs. Only mixed teams may delegate new issues.", "",
    `Mixed minus developers: ${format(mean)} merges/week (paired SD ${format(sd)}, ${interval}).`,
    "The paired t interval does not adjust for repeated workflow runs. The 95% bootstrap intervals below are descriptive.", "",
    "| Weekly metric | Developers | Mixed | Mixed minus developers | 95% paired interval |",
    "| --- | ---: | ---: | ---: | ---: |"];
  for (const key of ["merges", "submissions", "unsubmitted", "open", "unreviewed", "cappedHours", "calls", "paid", "pending", "escaped", "escapesPer100"]) {
    const { delta, ci95 } = effects[key];
    lines.push(`| ${key} | ${format(before[key])} | ${format(after[key])} | ${format(delta)} | ${ci95?.map(format).join(" to ") ?? "n/a"} |`);
  }
  lines.push("", "Inspect open work and pending defects before favoring higher throughput. These are simulations, not human playtests.");
  return { finding, markdown: lines.join("\n") };
}

if (import.meta.main) {
  const [batch, mode, value, ...extra] = process.argv.slice(2);
  assert(batch && mode && value && !extra.length, "Expected BATCH WORKLOAD PRIORITY or BATCH auto ROTATION");
  const rotation = Number(value);
  assert(Number.isSafeInteger(rotation) && rotation >= 0, "Expected a nonnegative integer");
  const choice = mode === "auto" ? nextScenario(archive(), rotation) : { workload: mode, priority: rotation };
  const record = measure(recipe(new Date().toISOString().slice(0, 10), batch, choice.workload, choice.priority));
  const { finding, markdown } = summarizeDelegation(record);
  saveExperiment({ ...record, finding });
  console.log(markdown);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `id=${record.id}\n`);
}
