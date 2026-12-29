import { studyEvaluator } from "../forecast/study.js";
import { observe } from "../forecast/statistics.js";
import { seedFor } from "../forecast/sampling.js";
import { freeze } from "../engine/modules/playbooks/manifest.js";

// One unit buys a matched pair of half-hour organization paths.
export const fidelities = freeze({
  queue: { role: "screen", method: "Pooled review queue", cost: 1 },
  surrogate: { role: "screen", method: "Bayesian regression", cost: 1 },
  reduced: { role: "discovery", method: "Two organizations", cost: 8 },
  short: { role: "discovery", method: "One hour", cost: 8 },
  full: { role: "discovery", method: "Enterprise", cost: 16 },
  reference: { role: "diagnostic", method: "Independent Phase 5 queues", cost: 4 },
  retrospective: { role: "external", method: "Authorized offline histories", cost: null },
  pilot: { role: "external", method: "Owner-authorized controlled pilot", cost: null },
});

export const questions = freeze({
  identify: "How much review work does a change require?",
  discriminate: "Are scheduled sweeps synchronized or staggered?",
  calibrate: "Does the forecast understate the review queue?",
  transfer: "Does the review bottleneck persist in a smaller population?",
  effect: "Does increasing automation improve matched delivery?",
  rank: "Should we expand automation at 60 offers/hour?",
  rare: "Can a quiet shift still miss multiple critical deadlines?",
  transition: "Does congestion migrate from runners to reviewers?",
});

function design(id, question, demand, fidelity = "full", overrides = {}) {
  const steps = fidelity === "short" ? 2 : 4;
  const config = { demand, orgs: fidelity === "reduced" ? 2 : 4, ...overrides };
  return { id, question, fidelity, config, steps, cost: config.orgs * steps };
}

export const designs = freeze([
  design("target", "rank", 60),
  design("review", "identify", 52, "short"),
  design("burst", "discriminate", 30, "short"),
  design("load", "calibrate", 72),
  design("small", "transfer", 52, "reduced"),
  design("isolate", "effect", 52, "full", { infrastructure: "dedicated" }),
  design("quiet", "rare", 30),
  design("capacity", "transition", 72, "full", { capacity: 12 }),
  design("early", "rank", 60, "short"),
  design("mini", "transfer", 60, "reduced"),
  design("brief", "rare", 30, "short"),
  design("rush", "calibrate", 72, "short"),
]);

export const policies = freeze({ current: .25, expand: .8 });
export const forecastManifest = freeze({
  version: 1, study: "enterprise-capacity", arm: "shared", origin: "empty synthetic enterprise",
  kind: "projection", horizons: [2, 4], controls: {}, factors: {},
  outcomes: Object.fromEntries(["value", "criticalMisses", "reviewQueue", "p95", "utilization"].map(metric =>
    [metric, { op: "terminal", metric, direction: metric === "value" ? "max" : "min" }])),
  sampling: { blocks: 2, method: "mc", seed: 621, maxTrials: 2 }, risk: { level: .9, quantiles: [.05, .95] },
});

export function outcome(d, current, expand) {
  const delta = expand.value - current.value - 6 * (expand.criticalMisses - current.criticalMisses);
  const win = Number(delta > 0), rare = Number(expand.criticalMisses >= 3);
  const signal = {
    identify: expand.reviewQueue >= 6, discriminate: expand.p95 >= 150,
    calibrate: expand.reviewQueue >= 12, transfer: expand.reviewQueue >= 12,
    effect: win, rank: win, rare, transition: expand.reviewQueue > current.reviewQueue + 8,
  }[d.question];
  return { signal: Number(signal), win, rare, delta, queue: expand.reviewQueue,
    wait: expand.p95, utilization: expand.utilization };
}

export function checkOutcome(row) {
  if (![row.signal, row.win, row.rare].every(v => v === 0 || v === 1) ||
      ![row.delta, row.queue, row.wait, row.utilization].every(Number.isFinite) || row.win !== Number(row.delta > 0))
    throw Error("Invalid paired enterprise observation");
  return row;
}

export async function enterpriseGrader(run) {
  const evaluate = await studyEvaluator(forecastManifest, run);
  return async ({ design: d, world }, { environmentSeed }) => {
    async function read(adoption) {
      const states = await evaluate({ config: { regime: "steady", ...d.config, ...world, adoption },
        steps: d.steps, seeds: { exogenous: environmentSeed } });
      const paths = observe(states, forecastManifest.outcomes);
      return Object.fromEntries(Object.entries(paths).map(([k, xs]) => [k, xs.at(-1)]));
    }
    return outcome(d, await read(policies.current), await read(policies.expand));
  };
}

export function panel(split, seed, count) {
  return Array.from({ length: count }, (_, replicate) => ({
    split, replicate, environmentSeed: seedFor("research-v1", split, seed, replicate),
  }));
}
