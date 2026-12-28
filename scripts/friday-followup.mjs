import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import "../public/cracktro/sim.js";
import { demand, factors, policies, simulate, stages } from "../public/cracktro/studies/friday-followup-model.js";
import recipe from "../public/cracktro/studies/friday-followup.json" with { type: "json" };
import { scenarioGenerator } from "../public/forecast/sampling.js";
import { pareto, searchCandidates, searchSpace } from "../public/optimization-search.js";
import { binaryDesign, mean } from "../src/engine/experiment-statistics.js";
import { isMain } from "../src/is-main.mjs";

const inputs = { size: [2, 5], concentration: [.25, .85], volume: [22, 66], severity: [.2, .65],
  staff: [2, 3], cluster: [0, 1], holiday: [0, 1], zone: [-5, 0, 8] };
const entries = (keys, fn) => Object.fromEntries(keys.map((k, i) => [k, fn(k, i)]));
export const streams = { dev: 16, validation: 1000, stress: 64 };
export function enterprises(stream) {
  const generator = scenarioGenerator({ sampling: { seed: `friday-${stream}`, method: "random" },
    factors: entries(Object.keys(inputs), k => ({ kind: "empirical", values: inputs[k] })) });
  return Array.from({ length: streams[stream] }, (_, index) => {
    const [{ seeds, inputs }] = generator.block(index);
    const env = inputs({});
    if (stream === "stress") Object.assign(env,
      { size: 5, concentration: .85, volume: 66, severity: .65, cluster: 1, holiday: 1 });
    return demand(seeds.exogenous, env);
  });
}

export const objectives = ["exposure", "severe", "cost", "fatigue", "debt", "delivered"];
export function loss(p) {
  return (p.exposure + p.severe) / 100000 + (p.cost + p.fatigue) / 100 + p.debt - p.delivered;
}

export const metrics = [...objectives, "observed", "unresolved", "unreleased", "deferred", "outstanding", "dormant",
  "prevented", "overtime", "rest", "labor", "standby", "deskHours", "authorizedHours", "authorityWait",
  "attributed", "scoped", "checks", "handoffs", "saturation", "growth", "ack", "contain", "verify",
  "sentinel", "late", "earlyLoss", "lateLoss", "earlyDelivery", "lateDelivery"];

// A fixed exogenous cohort with at least a full week of potential follow-up.
// Restricted latencies retain non-events instead of dropping slow cases.
export function vector(tape, policy) {
  const { cuts, cases, at } = simulate(tape, policy).finish();
  const last = cuts.at(-1);
  const shared = cases.filter(c => !c.release && c.at >= 336 && c.at < at - 168);
  const latency = key => mean(shared.map(c => Math.min(168, (c[key] ?? at) - c.onset)));
  const sentinel = cases.find(c => c.id === "case-3-1");
  const summary = { ...last, saturation: Number(last.saturated > 0),
    growth: Number(cuts.slice(-3).every((c, i) => c.backlog > cuts.at(i - 4).backlog)),
    ack: latency("acknowledged"), contain: latency("contained"), verify: latency("recoveredAt"),
    sentinel: sentinel.recoveredAt == null ? null : sentinel.recoveredAt - sentinel.onset,
    late: Number(sentinel.recoveredAt == null || sentinel.recoveredAt - sentinel.onset > 72),
    earlyLoss: loss(cuts[5]) - loss(cuts[1]), lateLoss: loss(last) - loss(cuts.at(-5)),
    earlyDelivery: cuts[5].delivered - cuts[1].delivered, lateDelivery: last.delivered - cuts.at(-5).delivered };
  return metrics.map(key => summary[key] == null ? null : Number(summary[key].toFixed(6)));
}

export const information = ["desk", "authority", "coverage", "ingestion", "retention", "budget"];
export const instruments = binaryDesign(information, { coverage: [.65, 1], ingestion: [8, 0], retention: [6, 168], budget: [1, 4] });
export const allocations = { local: {}, stagger: { stagger: true }, desk: { hire: "desk" },
  engineer: { hire: "engineer" }, operator: { hire: "operator" },
  ...entries(stages, extra => ({ extra })) };

async function development() {
  const tapes = enterprises("dev");
  const design = { parameters: entries([...factors, "cutoff"], () =>
    ({ distribution: "choice", initial: false, values: [false, true] })),
    constraints: [], seeds: { search: "friday-hill" },
    search: { algorithm: "hill", evaluations: 32, restarts: 2, probes: 9 } };
  const space = searchSpace(design);
  function evaluate(parameters, { id }) {
    const observations = tapes.map(t => vector(t, parameters));
    const means = entries(objectives, (_, i) => mean(observations.map(v => v[i])));
    return { id, parameters, score: -loss(means), means, observations };
  }
  const search = await searchCandidates(design, space, evaluate(space.baseline, { id: 0 }), evaluate);
  const frontier = pareto(search.history, objectives.map(metric =>
    ({ metric, direction: metric === "delivered" ? "max" : "min" }))).map(p => p.id);
  const selected = search.history.reduce((a, b) => b.score > a.score ? b : a);
  const mechanisms = tapes.slice(0, 8).map(t => ({
    seed: t.seed, env: t.env,
    factorial: binaryDesign(factors).map(p => vector(t, { ...p, cutoff: true })),
    information: instruments.map(p => vector(t, { ...p, monitor: true })),
    allocations: entries(Object.keys(allocations), k => vector(t, allocations[k])),
  }));
  return { metrics, seeds: tapes.map(t => t.seed), design, search, frontier, selected: selected.id, mechanisms };
}

export const baselines = ["local", "cutoff", "monitor", "bounded", "call", "rested"];
function forecast(development) {
  const selected = development.search.history[development.selected];
  assert.equal(selected.score, Math.max(...development.search.history.map(p => p.score)));
  const arms = { ...entries(baselines, k => policies[k]), selected: selected.parameters };
  return { metrics, arms, ...entries(["validation", "stress"], stream => enterprises(stream).map(t =>
    ({ seed: t.seed, env: t.env, rows: entries(Object.keys(arms), k => vector(t, arms[k])) }))) };
}

// Post-selection diagnostic, not part of selection or the registered test.
function missingEvidence() {
  const { arms } = readArchive("forecast");
  const settings = { ingestion: 8, retention: 6 };
  return { metrics, settings, rows: enterprises("stress").map(t => ({
    seed: t.seed, ...entries(["local", "call", "selected"], k => vector(t, { ...arms[k], ...settings })),
  })) };
}

export function readArchive(name) {
  return JSON.parse(readFileSync(new URL(`../spec/empirical/friday-followup-${name}.json`, import.meta.url), "utf8"));
}

function cohorts() {
  return recipe.seeds.flatMap(seed => Object.values(recipe.arms).map(({ policy }) => {
    const tape = demand(seed);
    const { cuts, cases } = simulate(tape, policies[policy], { closed: true }).finish();
    const stream = simulate(tape, policies[policy]).finish();
    return { seed, policy, fixed: cuts[11], follow: cuts[13] ?? cuts.at(-1), final: cuts.at(-1),
      stream: stream.cuts.at(-1), incidents: cases.map(c => ({
        id: c.id, kind: c.release ? "release" : "infrastructure", at: c.at, onset: c.onset ?? null,
        contained: c.contained ?? null, recoveredAt: c.recoveredAt ?? null, prevented: !!(c.prevented && c.done),
      })) };
  }));
}

if (isMain(import.meta.url)) {
  const commands = { development, forecast: () => forecast(readArchive("development")), cohorts, missingEvidence };
  const command = process.argv[2];
  if (!Object.hasOwn(commands, command)) throw new Error("Expected development, forecast, missingEvidence or cohorts");
  console.log(JSON.stringify(await commands[command]()));
}
