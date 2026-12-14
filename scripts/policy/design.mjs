import { freeze } from "../../src/engine/playbooks/manifest.js";
import { QUANTUM } from "../../src/engine/playbooks/decision.js";
import { configuration } from "./train.mjs";
import { configurations } from "./selection.mjs";
import { families, stressors } from "./simulator.mjs";
import { planSamples } from "./statistics.mjs";

export const phases = [
  "design", "acquire", "validate", "analyze", "split", "baselines", "train", "tune", "evaluate",
  "simulate", "stress-test", "benchmark", "shadow", "activate", "drift", "retrain",
];
const invariants = ["eligibility", "claims", "payroll", "approvals", "no-mutation", "no-leakage", "finite", "bounded", "replay"];
const baselines = ["utility", "random", "contextual", "linear", "tiny"];
const measures = ["cappedHours", "reviewHours", "issueAge", "debtGrowth", "escapesPer100", "ciRecovery", "delegation",
  "paid", "attention", "concentration", "collisions", "cancelled", "diversity", "oscillations", "recoveryHours", "playerControl",
  "unreviewed", "pending", "open", "openIssues", "outstanding", "unresolved", "merges", "throughput", "reviews", "ciUnresolved"];

export function template(prefix = "pilot") {
  const seeds = (name, n) => Array.from({ length: n }, (_, i) => `${prefix}-${name}-${i}`);
  return {
    version: 1, kind: "exploratory", hypothesis: "Context-sensitive offer ranking reduces time waiting for a first review.",
    behavior: "Prefer older eligible reviews without concentrating work on a few residents.",
    roles: ["developer"], cohort: { roles: ["developer"] }, logging: "contextual",
    primary: [{ metric: "cappedHours", direction: "min", minimum: .5, expectedSD: 1 }],
    secondary: ["merges", "issueAge", "debtGrowth", "outstanding", "attention", "paid"],
    guardrails: [{ metric: "diversity", direction: "max", margin: .1 },
      { metric: "concentration", direction: "min", margin: .05 }, { metric: "escapesPer100", direction: "min", margin: 2 }],
    invariants: [...invariants], baselines: [...baselines], comparisons: ["utility", "contextual", "linear", "tiny"],
    architectures: [[8], [16]], workloads: ["standard", "manual"], populations: [6, 10],
    training: { base: { loss: "choice" }, search: "grid", grid: { learningRate: [.01, .04] }, configurations: 4,
      epochs: 6, folds: 2, fractions: [.01, .05, .1, .25, .5, .75, 1], objective: "agreement" },
    simulation: { budget: 500, warmup: 0, horizons: [6, 24, 48], miningPairs: 2 },
    split: { method: "random", fractions: [.6, .2, .2] },
    seeds: { split: `${prefix}-split`, search: `${prefix}-search`, training: seeds("fit", 2), data: seeds("data", 10),
      simulation: seeds("town", 3), stress: seeds("stress", 1), shadow: seeds("shadow", 2), monitor: seeds("monitor", 3),
      mining: seeds("mining", 2), counterfactual: `${prefix}-branch` },
    authority: [0, .1, .25, .5, 1],
    thresholds: { validationScore: .7, testScore: .65, seedSD: .15, minRuns: 3, alpha: .05, power: .8,
      sensitivity: .75, absoluteError: 1e-5, relativeError: .01, quantizationRate: .01, rankingRate: .01, fallbackRate: .1,
      shadowDecisions: 10, saturation: .25, latencyMs: 10, bytes: 1e6,
      drift: { minimum: 20, persistence: 2, smoothing: .5, js: .1, psi: .25, ks: .2 } },
  };
}

function requireValue(test, message) {
  if (!test) throw new TypeError(`Experiment manifest: ${message}`);
}
const text = x => typeof x === "string" && !!x.trim();
const positive = x => Number.isFinite(x) && x > 0;
const count = n => Number.isInteger(n) && n > 0;
const unique = xs => Array.isArray(xs) && xs.length && new Set(xs).size === xs.length;
const increasing = xs => unique(xs) && xs.every((x, i) => !i || x > xs[i - 1]);
const includes = (xs, required) => unique(xs) && required.every(v => xs.includes(v));

function conditions(settings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return false;
  const ranges = { issues: [0, 1000], reviewers: [1, 64], coins: [0, 100000], flake: [0, 99], build: [1, 1440],
    sessions: [0, 8], repositories: [1, 8], skill: [0, 100] };
  return Object.entries(settings).every(([key, value]) => {
    if (Object.hasOwn(ranges, key)) return Number.isInteger(value) && value >= ranges[key][0] && value <= ranges[key][1];
    if (key === "personality") return ["balanced", "cautious", "focused"].includes(value);
    if (key === "proficiency") return ["learning", "practiced", "experienced"].includes(value);
    if (key === "intervention") return ["none", "prioritize-review"].includes(value);
    return ["agents", "triage", "manager", "meetings", "debt", "fixed"].includes(key) && typeof value === "boolean";
  });
}

export function samplePlan(d) {
  const alpha = d.thresholds.alpha / (d.comparisons.length * d.primary.length);
  return d.primary.map(p => {
    const estimate = planSamples(p.expectedSD, p.minimum, d.seeds.simulation.length, alpha, d.thresholds.power);
    return { metric: p.metric, ...estimate, required: Math.max(estimate.required, Math.ceil(Math.log2(2 / alpha))) };
  });
}

export function validateDesign(input) {
  const d = structuredClone(input);
  requireValue(d?.version === 1 && ["exploratory", "confirmatory"].includes(d.kind) && text(d.hypothesis) &&
    text(d.behavior) && unique(d.roles) && d.roles.every(x => ["developer", "pm"].includes(x)), "design and intended population required");
  if (d.kind === "confirmatory") requireValue(/^[a-f0-9]{64}$/.test(d.prior), "cite the registered exploratory hypothesis");
  requireValue(includes(d.invariants, invariants) && d.invariants.length === invariants.length, "mandatory invariants cannot be disabled");
  const expected = d.production ? [...baselines, "production"] : baselines;
  requireValue(includes(d.baselines, expected) && d.baselines.length === expected.length &&
    includes(d.comparisons, expected.filter(b => b !== "random")) && d.comparisons.every(b => expected.includes(b)), "missing comparative baseline");
  requireValue(unique(d.workloads) && d.workloads.every(f => Object.hasOwn(families, f)) &&
    unique(d.populations) && d.populations.every(n => count(n) && n <= 64), "workload families and populations");
  if (d.conditions !== undefined) requireValue(d.conditions && typeof d.conditions === "object" && !Array.isArray(d.conditions) &&
    Object.entries(d.conditions).every(([family, settings]) => d.workloads.includes(family) && conditions(settings)), "invalid development conditions");
  requireValue(["utility", "random", "contextual"].includes(d.logging), "unknown logging policy");
  requireValue(d.cohort && typeof d.cohort === "object" && !Array.isArray(d.cohort) &&
    Object.keys(d.cohort).every(key => ["personalities", "roles", "owners", "repositories", "towns"].includes(key) &&
    unique(d.cohort[key]) && d.cohort[key].every(text)), "invalid deployment cohort");
  requireValue((d.cohort.roles ?? d.roles).every(role => d.roles.includes(role)) &&
    (d.cohort.personalities ?? []).every(p => ["balanced", "cautious", "focused"].includes(p)), "undeclared cohort population");
  d.cohort.roles ??= d.roles;
  requireValue(Array.isArray(d.primary) && d.primary.length && Array.isArray(d.guardrails) && d.guardrails.length &&
    unique(d.secondary) && d.secondary.every(m => measures.includes(m)), "specify objectives and guardrails");
  for (const p of [...d.primary, ...d.guardrails]) {
    requireValue(measures.includes(p.metric) && ["max", "min"].includes(p.direction) &&
      (p.family === undefined || d.workloads.includes(p.family)), "invalid metric, direction or scenario");
  }
  requireValue(unique([...d.primary, ...d.guardrails].map(p => `${p.family ?? "*"}:${p.metric}`)) &&
    d.primary.every(p => positive(p.minimum) && positive(p.expectedSD)) &&
    d.primary.some(p => !["throughput", "merges", "reviews"].includes(p.metric)) &&
    d.guardrails.every(p => Number.isFinite(p.margin) && p.margin >= 0), "predeclare practical effects, variability, non-productivity objective and margins");
  const { seeds, training, simulation, thresholds: t } = d;
  const all = [];
  for (const key of ["data", "training", "simulation", "stress", "shadow", "monitor", "mining"]) {
    requireValue(unique(seeds?.[key]) && seeds[key].every(text), `distinct ${key} seeds required`);
    all.push(...seeds[key]);
  }
  if (d.mining) {
    requireValue(Array.isArray(d.mining) && d.mining.every(p => text(p.seed) && d.workloads.includes(p.family) &&
      d.populations.includes(p.population) && conditions(p.conditions)), "invalid targeted training plan");
    all.push(...d.mining.map(p => p.seed));
  }
  requireValue(text(seeds.split) && text(seeds.search) && text(seeds.counterfactual) && unique([...all, seeds.split, seeds.search, seeds.counterfactual]) &&
    seeds.data.length >= 3 && seeds.training.length >= 2, "seed reuse or too few independent runs");
  requireValue(d.split && ["random", "chronological"].includes(d.split.method) && d.split.fractions?.length === 3 &&
    d.split.fractions.every(positive) && Math.abs(d.split.fractions.reduce((a, b) => a + b) - 1) < 1e-8, "invalid development partition");
  requireValue(count(training?.epochs) && count(training.configurations) && count(training.folds) && training.folds >= 2 &&
    ["grid", "random", "halving"].includes(training.search) && ["agreement", "mae", "ndcg"].includes(training.objective) &&
    increasing(training.fractions) && training.fractions.every(positive) && training.fractions.at(-1) === 1 &&
    Array.isArray(d.architectures) && d.architectures.length && d.architectures.every(h => Array.isArray(h) && h.length), "invalid training plan");
  for (const hidden of d.architectures) configuration({ ...training.base, hidden, epochs: training.epochs });
  for (const params of configurations(d)) configuration(params);
  requireValue(increasing(d.authority) && d.authority[0] === 0 && d.authority.length >= 2 &&
    d.authority.every(v => Number.isFinite(v) && v <= 1), "authority must start in shadow and stay bounded");
  requireValue(count(simulation?.budget) && increasing(simulation.horizons) && simulation.horizons.every(h => positive(h) && Number.isInteger(h * 4)) &&
    Number.isFinite(simulation.warmup) && simulation.warmup >= 0 && Number.isInteger(simulation.warmup * 4) && count(simulation.miningPairs) &&
    simulation.miningPairs <= seeds.mining.length, "invalid simulation budget or horizons");
  const runs = seeds.simulation.length * d.populations.length * d.workloads.length;
  const planned = seeds.data.length + (d.mining?.length ?? 0) + runs * (expected.length + d.authority.length) +
    seeds.stress.length * Object.keys(stressors).length * 2 + seeds.shadow.length * 2 + seeds.monitor.length * (d.authority.length - 1) +
    simulation.miningPairs * 2 + 4;
  requireValue(planned <= simulation.budget, `planned ${planned} runs exceed budget`);
  requireValue(t && count(t.minRuns) && t.minRuns >= 2 && positive(t.alpha) && t.alpha <= .1 && positive(t.power) && t.power > .5 && t.power < 1 &&
    [t.validationScore, t.testScore].every(score => Number.isFinite(score) && (training.objective === "mae" ? score <= 0 : score >= 0 && score <= 1)) &&
    ["sensitivity", "absoluteError", "relativeError", "latencyMs", "bytes", "seedSD"].every(k => positive(t[k])) &&
    t.absoluteError * QUANTUM < .5 &&
    ["quantizationRate", "rankingRate", "saturation", "fallbackRate"].every(k => Number.isFinite(t[k]) && t[k] >= 0 && t[k] <= 1) &&
    count(t.shadowDecisions) && count(t.drift?.minimum) && count(t.drift.persistence) &&
    ["smoothing", "js", "psi", "ks"].every(k => positive(t.drift[k])), "invalid qualification thresholds");
  if (d.kind === "confirmatory") {
    requireValue(seeds.simulation.length >= t.minRuns && samplePlan(d).every(p => p.required <= seeds.simulation.length),
      "underpowered confirmatory design; register an adequate fixed sample before collection");
  }
  return freeze(d);
}
