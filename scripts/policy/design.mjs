import { freeze } from "../../src/engine/playbooks/manifest.js";
import { QUANTUM } from "../../src/engine/playbooks/decision.js";
import { configuration } from "./train.mjs";
import { configurations } from "./selection.mjs";
import { stressors } from "./simulator.mjs";
import { planSamples } from "./statistics.mjs";
import { conditions, measures, resolveContributions } from "./catalog.mjs";

export const phases = [
  "design", "acquire", "validate", "analyze", "split", "baselines", "train", "tune", "evaluate",
  "simulate", "stress-test", "benchmark", "shadow", "activate", "drift", "retrain",
  "challenge", "incident", "retire", "audit", "synthesize",
];
const invariants = ["eligibility", "claims", "payroll", "approvals", "no-mutation", "no-leakage", "finite", "bounded", "replay"];
const baselines = ["utility", "random", "contextual", "linear", "tiny"];

export function template(prefix = "pilot", evolve = false, campaign = false) {
  const seeds = (name, n) => Array.from({ length: n }, (_, i) => `${prefix}-${name}-${i}`);
  const { catalog: _catalog, conditions: _conditions, ...editable } = resolveContributions({
    version: 1, kind: "exploratory", hypothesis: "Context-sensitive offer ranking reduces time waiting for a first review.",
    behavior: "Prefer older eligible reviews without concentrating work on a few residents.",
    roles: ["developer"], cohort: "developers", logging: "contextual",
    primary: ["first-review"],
    secondary: ["merges", "issueAge", "debtGrowth", "outstanding", "attention", "paid"],
    guardrails: ["action-mix", "balance", "escapes"],
    invariants: [...invariants], baselines: [...baselines], comparisons: ["utility", "contextual", "linear", "tiny"],
    architectures: ["small", "medium"], workloads: ["standard", "manual"], populations: [6, 10],
    training: { base: { loss: "choice", optimizer: "sarah" }, search: "grid", grid: { learningRate: [.01, .04] }, configurations: 4,
      epochs: 6, folds: 2, fractions: [.01, .05, .1, .25, .5, .75, 1], objective: "agreement" },
    simulation: { budget: 500, warmup: 0, horizons: [6, 24, 48], miningPairs: 2, challengeRounds: 2, auditEvery: 1 },
    split: { method: "random", fractions: [.6, .2, .2] },
    seeds: { split: `${prefix}-split`, search: `${prefix}-search`, training: seeds("fit", 2), data: seeds("data", 10),
      simulation: seeds("town", 3), stress: seeds("stress", 1), shadow: seeds("shadow", 2), monitor: seeds("monitor", 3),
      mining: seeds("mining", 2), counterfactual: `${prefix}-branch`, challenge: `${prefix}-challenge` },
    authority: "gradual",
    thresholds: { validationScore: .7, testScore: .65, seedSD: .15, minRuns: 3, alpha: .05, power: .8,
      sensitivity: .75, absoluteError: 1e-5, relativeError: .01, quantizationRate: .01, rankingRate: .01, fallbackRate: .1,
      shadowDecisions: 10, saturation: .25, latencyMs: 10, bytes: 1e6,
      drift: "persistent" },
  });
  if (campaign) {
    editable.architectures = editable.architectures.slice(0, 1);
    Object.assign(editable.training, { search: "spsa", configurations: 13,
      grid: { learningRate: [.0025, .1], clip: [.5, 8], maximum: [1, 8] } });
    editable.simulation.budget = 600;
  } else if (evolve) {
    Object.assign(editable.training, { search: "evolution", configurations: 6,
      evolution: { population: 2, preferences: { review: [0, 2, 4], repair: [-2, 0, 2], delegate: [-2, 0, 2] } } });
  }
  if (evolve || campaign) editable.seeds.evolution = seeds("evolution", 2);
  return editable;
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

export function samplePlan(d) {
  const alpha = d.thresholds.alpha / (d.comparisons.length * d.primary.length);
  return d.primary.map(p => {
    const estimate = planSamples(p.expectedSD, p.minimum, d.seeds.simulation.length, alpha, d.thresholds.power);
    return { metric: p.metric, ...estimate, required: Math.max(estimate.required, Math.ceil(Math.log2(2 / alpha))) };
  });
}

export function validateDesign(input, extension = null) {
  requireValue(input?.version === 1 && ["exploratory", "confirmatory"].includes(input.kind) && text(input.hypothesis) &&
    text(input.behavior) && unique(input.roles) && input.roles.every(x => ["developer", "pm"].includes(x)), "design and intended population required");
  requireValue(input.thresholds && [input.primary, input.guardrails, input.architectures].every(a => Array.isArray(a) && a.length),
    "specify objectives, guardrails, architectures and thresholds");
  const d = resolveContributions(input, extension);
  if (d.kind === "confirmatory") requireValue(/^[a-f0-9]{64}$/.test(d.prior), "cite the registered exploratory hypothesis");
  requireValue(includes(d.invariants, invariants) && d.invariants.length === invariants.length, "mandatory invariants cannot be disabled");
  const expected = d.production ? [...baselines, "production"] : baselines;
  requireValue(includes(d.baselines, expected) && d.baselines.length === expected.length &&
    includes(d.comparisons, expected.filter(b => b !== "random")) && d.comparisons.every(b => expected.includes(b)), "missing comparative baseline");
  requireValue(unique(d.workloads) && d.workloads.every(f => !Object.hasOwn(stressors, f)) &&
    unique(d.populations) && d.populations.every(n => count(n) && n <= 64), "workload families and populations");
  requireValue(["utility", "random", "contextual"].includes(d.logging), "unknown logging policy");
  requireValue((d.cohort.roles ?? d.roles).every(role => d.roles.includes(role)), "undeclared cohort population");
  d.cohort.roles ??= d.roles;
  requireValue(unique(d.secondary) && d.secondary.every(m => measures.includes(m)) &&
    [...d.primary, ...d.guardrails].every(p => p.family === undefined || d.workloads.includes(p.family)), "invalid metric or scenario");
  requireValue(unique([...d.primary, ...d.guardrails].map(p => `${p.family ?? "*"}:${p.metric}`)) &&
    d.primary.some(p => !["throughput", "merges", "reviews"].includes(p.metric)), "predeclare distinct metrics and a non-productivity objective");
  const { seeds, training, simulation, thresholds: t } = d;
  const evolve = training?.search === "evolution", development = evolve || training?.search === "spsa";
  const all = [];
  for (const key of ["data", "training", "simulation", "stress", "shadow", "monitor", "mining", ...development ? ["evolution"] : []]) {
    requireValue(unique(seeds?.[key]) && seeds[key].every(text), `distinct ${key} seeds required`);
    all.push(...seeds[key]);
  }
  requireValue(text(seeds.challenge) && count(simulation?.challengeRounds) && simulation.challengeRounds <= 16 &&
    count(simulation.auditEvery) && simulation.auditEvery <= seeds.monitor.length, "invalid challenge budget or audit schedule");
  d.challengeSeeds = Array.from({ length: simulation.challengeRounds }, (_, round) =>
    seeds.simulation.map((_, i) => `${seeds.challenge}-${round}-${i}`));
  all.push(...d.challengeSeeds.flat());
  if (d.mining) {
    requireValue(Array.isArray(d.mining) && d.mining.every(p => text(p.seed) && d.workloads.includes(p.family) &&
      d.populations.includes(p.population) && conditions(p.conditions) && (p.source === undefined || p.source === "targeted" ||
        p.source === "uniform" && !Object.keys(p.conditions).length)), "invalid mining training plan");
    all.push(...d.mining.map(p => p.seed));
  }
  requireValue(text(seeds.split) && text(seeds.search) && text(seeds.counterfactual) && unique([...all, seeds.split, seeds.search, seeds.counterfactual]) &&
    seeds.data.length >= 3 && seeds.training.length >= 2, "seed reuse or too few independent runs");
  requireValue(d.split && ["random", "chronological"].includes(d.split.method) && d.split.fractions?.length === 3 &&
    d.split.fractions.every(positive) && Math.abs(d.split.fractions.reduce((a, b) => a + b) - 1) < 1e-8, "invalid development partition");
  requireValue(count(training?.epochs) && count(training.configurations) && count(training.folds) && training.folds >= 2 &&
    ["grid", "random", "halving", "evolution", "spsa"].includes(training.search) && ["agreement", "mae", "ndcg"].includes(training.objective) &&
    increasing(training.fractions) && training.fractions.every(positive) && training.fractions.at(-1) === 1, "invalid training plan");
  requireValue(evolve ? count(training.evolution?.population) && training.evolution.population >= 2 &&
    training.configurations > training.evolution.population && training.configurations % training.evolution.population === 0 &&
    !training.base?.preferences && !training.grid?.preferences : !training.evolution && (development || !seeds.evolution), "invalid evolution plan");
  for (const hidden of d.architectures) configuration({ ...training.base, hidden, epochs: training.epochs });
  for (const params of configurations(d)) configuration(params);
  requireValue(count(simulation?.budget) && increasing(simulation.horizons) && simulation.horizons.every(h => positive(h) && Number.isInteger(h * 4)) &&
    Number.isFinite(simulation.warmup) && simulation.warmup >= 0 && Number.isInteger(simulation.warmup * 4) && count(simulation.miningPairs) &&
    simulation.miningPairs <= seeds.mining.length, "invalid simulation budget or horizons");
  const runs = seeds.simulation.length * d.populations.length * d.workloads.length;
  const planned = seeds.data.length + (d.mining?.length ?? 0) + runs * (expected.length + d.authority.length + 2 * simulation.challengeRounds) +
    seeds.stress.length * Object.keys(stressors).length * 2 + seeds.shadow.length * 2 + seeds.monitor.length * (d.authority.length - 1) +
    simulation.miningPairs * 2 + 6 + (development ? seeds.evolution.length * d.workloads.length * d.populations.length *
      (1 + training.configurations * seeds.training.length) : 0);
  requireValue(planned <= simulation.budget, `planned ${planned} runs exceed budget`);
  requireValue(t && count(t.minRuns) && t.minRuns >= 2 && positive(t.alpha) && t.alpha <= .1 && positive(t.power) && t.power > .5 && t.power < 1 &&
    [t.validationScore, t.testScore].every(score => Number.isFinite(score) && (training.objective === "mae" ? score <= 0 : score >= 0 && score <= 1)) &&
    ["sensitivity", "absoluteError", "relativeError", "latencyMs", "bytes", "seedSD"].every(k => positive(t[k])) &&
    t.absoluteError * QUANTUM < .5 &&
    ["quantizationRate", "rankingRate", "saturation", "fallbackRate"].every(k => Number.isFinite(t[k]) && t[k] >= 0 && t[k] <= 1) &&
    count(t.shadowDecisions), "invalid qualification thresholds");
  if (d.kind === "confirmatory") {
    requireValue(seeds.simulation.length >= t.minRuns && samplePlan(d).every(p => p.required <= seeds.simulation.length),
      "underpowered confirmatory design; register an adequate fixed sample before collection");
  }
  return freeze(d);
}

export function challengeDesign(design, round) {
  const simulation = design.challengeSeeds[round];
  if (!simulation) throw new Error("Registered challenge budget exhausted");
  return { ...design, baselines: ["champion"], comparisons: ["champion"], seeds: { ...design.seeds, simulation } };
}
