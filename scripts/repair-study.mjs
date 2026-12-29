// Independent observations are entire towns, never PRs, developers or ticks.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { contrast, scorecard } from "./playbook-study.mjs";
import { arms, run } from "../src/engine/studies/repair-study.js";
import { ratio, sum } from "../src/engine/experiment-statistics.js";
export { run };

const map = (object, fn) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, fn(value, key)]));

const panels = {
  A: ["control", "small", "large"], B: ["control", "poor", "excellent"], C: ["control", "noSpread", "wide"],
  D: ["control", "novice", "unfamiliar", "expert"], E: ["control", "brief", "juniorReview", "blind", "thorough", "tests"],
  F: ["mixed", "interrupted", "deferred", "interruptedDeferred"], G: ["weak", "strong", "weakLow", "strongLow"],
  H: ["clean", "debt"], I: ["mixed", "agent"], J: ["mixed", "deferred", "batched", "senior", "adaptive"],
  density: ["control", "noDefects", "dense"], sizeExponent: ["large", "flatter"], qualityExponent: ["poor", "steeper"],
  frequency: ["oneMeeting", "interrupted"], recovery: ["interrupted", "noCheckpoint"], debtFactor: ["debt", "noDebtMultiplier"],
  agentParameters: ["agent", "fast", "expensive", "unreliable", "partial"],
  agentFallback: ["partialLong", "fallback"],
};

export function distribution(values) {
  const sorted = values.filter(v => v != null).sort((a, b) => a - b);
  assert(sorted.every(Number.isFinite));
  const n = sorted.length;
  if (!n) return { n };
  const total = sum(sorted), mean = total / n;
  const moment = k => sum(sorted.map(x => (x - mean) ** k)) / n;
  const sd = Math.sqrt(moment(2));
  const q = p => sorted[Math.ceil(n * p) - 1];
  return { n, mean, p50: q(.5), p90: q(.9), p99: q(.99), zeroShare: sorted.filter(v => !v).length / n,
    skewness: sd ? moment(3) / sd ** 3 : null, topFifthShare: ratio(sum(sorted.slice(-Math.ceil(n / 5))), total) };
}

function summarizePRs(runs) {
  const rows = runs.flatMap(run => run.rows);
  const merged = rows.filter(p => p.state === "merged");
  const fields = ["intrinsicMinutes", "activeMinutes", "elapsedMinutes", "flowMinutes", "reviews", "revisions", "repairWaitMinutes"];
  return { ...Object.fromEntries(fields.map(key => [key, distribution(rows.map(p => p[key]))])),
    mergedActiveMinutes: distribution(merged.map(p => p.activeMinutes)),
    positiveMergedMinutes: distribution(merged.filter(p => p.activeMinutes > 0).map(p => p.activeMinutes)) };
}

export function study(count = 32, panel = "development") {
  assert(Number.isSafeInteger(count) && count >= 2, "Use at least two distinct seeds");
  assert(["development", "validation"].includes(panel), "Expected development or validation");
  const seeds = Array.from({ length: count }, (_, i) => `repair-${panel}-${i}`);
  const runs = map(arms, (options, arm) => seeds.map(seed => {
    try { return run(seed, options); }
    catch (cause) { throw new Error(`Repair study: ${arm}, ${seed}`, { cause }); }
  }));
  const means = map(runs, rows => scorecard(rows));
  const distributions = map(runs, summarizePRs);
  const comparisons = map(panels, ([base, ...others]) =>
    Object.fromEntries(others.map(name => [name, contrast(runs[base], runs[name])])));
  const interactions = {
    interruptionByDeferral: contrast(runs.deferred, runs.interruptedDeferred, runs.mixed, runs.interrupted),
    repairQualityByDetection: contrast(runs.weak, runs.strong, runs.weakLow, runs.strongLow),
  };
  const checks = {
    size: means.small.initial < means.control.initial && means.control.initial < means.large.initial,
    quality: means.poor.initial > means.control.initial && means.control.initial > means.excellent.initial,
    noDefects: means.noDefects.initial === 0,
    zeroWork: distributions.control.mergedActiveMinutes.zeroShare > 0 && distributions.control.mergedActiveMinutes.zeroShare < 1,
    rightTail: distributions.control.mergedActiveMinutes.skewness > 0,
    assistanceUsed: means.agent.agentMinutes > 0,
    history: means.debt.initialDebt > means.clean.initialDebt,
  };
  const noMerges = map(runs, rows => rows.filter(row => !row.metrics.merges).map(row => row.seed));
  const measurements = map(runs, rows => map(rows[0].metrics, (_, key) => rows.map(row => row.metrics[key])));
  return { seeds, arms, panels, means, distributions, comparisons, interactions, checks, noMerges, measurements };
}

const outcomes = {
  A: ["initialPerPR", "activeMinutes", "reviews"], B: ["activeMinutes", "escapesPer100", "merges"],
  C: ["zeroReworkShare", "activeMinutes", "open"], D: ["activeMinutes", "elapsedMinutes", "regressionsPerRevision"],
  E: ["reviewMinutes", "detected", "escapesPer100", "activeMinutes"], F: ["flowMinutes", "repairWaitMinutes", "merges"],
  G: ["mergedShare", "revisions", "abandoned"], H: ["implementationMinutes", "activeMinutes", "interest", "submissions"],
  I: ["humanMinutes", "agentMinutes", "reviewMinutes", "escapesPer100", "cleanMerges", "tokenCost"],
  J: ["adaJobs", "adaCleanMerges", "escalations", "repairShare", "merges", "cleanMerges"],
  agentFallback: ["queued", "humanMinutes", "cleanMerges"],
};

function fieldsFor(key) {
  return outcomes[key] ?? (key === "agentParameters" ? outcomes.I : ["initialPerPR", "activeMinutes", "merges"]);
}

// Preserve primary outcome columns and their denominators without copying
// thousands of derived statistics into the ordinary playbook archive.
export function observations({ node, commit, dirty, seeds, arms, panels, measurements }) {
  const columns = map(measurements, (series, arm) => {
    const keys = Object.keys(panels).filter(key => panels[key].includes(arm)).flatMap(fieldsFor);
    const keep = new Set(["merges", "escaped", "open", "queued", "activeMinutes", "regressions", "revisions", ...keys]);
    return Object.fromEntries(Object.entries(series).filter(([key]) => keep.has(key)));
  });
  return { node, commit, dirty, seeds, arms, panels, measurements: columns };
}

function report(data) {
  const number = x => x == null ? "—" : Number(x.toFixed(3));
  const effect = ({ delta, ci95, n }) => `${number(delta)} [${ci95?.map(number).join(", ") ?? "—"}] (${n})`;
  const lines = [
    "# RepoTown repair study", "",
    `${data.commit}${data.dirty ? " (dirty)" : ""}, Node ${data.node}; ${data.seeds[0]} through ${data.seeds.at(-1)}.`,
    "Simulated treatment minus reference, paired 95% bootstrap intervals (towns). See spec/repair-study.md for units and censoring.", "",
    "Panel | Reference → treatment | Outcome | Reference | Treatment | Difference [95% CI] (n)",
    "---|---|---|---:|---:|---:",
  ];
  for (const [key, [base, ...others]] of Object.entries(panels)) {
    for (const arm of others) for (const field of fieldsFor(key)) {
      lines.push([key, `${base} → ${arm}`, field, number(data.means[base][field]), number(data.means[arm][field]),
        effect(data.comparisons[key][arm][field])].join(" | "));
    }
  }
  lines.push("", "Interaction | Merges | Active minutes", "---|---:|---:");
  for (const [key, metrics] of Object.entries(data.interactions))
    lines.push([key, effect(metrics.merges), effect(metrics.activeMinutes)].join(" | "));
  lines.push("", "Arm | PR distribution | n | P50 | P90 | P99 | Zero share | Skewness | Top fifth share",
    "---|---|---:|---:|---:|---:|---:|---:|---:");
  for (const arm of panels.C) for (const [key, d] of Object.entries(data.distributions[arm]))
    lines.push([arm, key, d.n, ...[d.p50, d.p90, d.p99, d.zeroShare, d.skewness, d.topFifthShare].map(number)].join(" | "));
  lines.push("", "## Structural checks", "");
  for (const [key, ok] of Object.entries(data.checks)) lines.push(`- ${key}: ${ok ? "observed" : "not observed"}`);
  for (const [key, seeds] of Object.entries(data.noMerges))
    if (seeds.length) lines.push(`- No merge by cutoff (${key}): ${seeds.join(", ")}`);
  return lines.join("\n");
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    seeds: { type: "string", default: "32" }, panel: { type: "string" }, markdown: { type: "boolean" },
  } });
  const git = (...args) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  const commit = git("rev-parse", "HEAD"), dirty = !!git("status", "--porcelain", "--", "../src/engine", ".");
  const data = { node: process.version, commit, dirty, ...study(Number(values.seeds), values.panel) };
  console.log(values.markdown ? report(data) : JSON.stringify(data));
  if (data.seeds.length >= 32 && Object.values(data.checks).includes(false)) process.exitCode = 1;
}
