import { research } from "../../public/research/campaign.js";
import { observeEvidence, protocol, strategies } from "../../public/research/design.js";
import { designs, enterpriseGrader, panel } from "../../public/research/enterprise.js";
import { mean, sum } from "../policy/statistics.mjs";
import { digest } from "./enterprise-validation.mjs";

const budget = 64;
const brier = (p, outcomes) => mean(outcomes.map(r => (p - r.win) ** 2));

function metrics(evidence, report, world, confirmation) {
  const { state, history, spec: { maxTrials, ...spec } } = report;
  const actual = mean(confirmation.map(r => r.win));
  const optimal = actual > spec.threshold ? "expand" : "current";
  const path = Array.from({ length: history.length + 1 }, (_, i) => observeEvidence(evidence, spec, history.slice(0, i)));
  const initial = path[0], last = state.trajectory.at(-1);
  const regret = s => s.recommendation === optimal ? 0 : Math.abs(actual - spec.threshold);
  const first = path.findIndex((_, i) => path.slice(i).every(s => s.recommendation === optimal));
  const truth = state.posterior[world];
  const info = Math.log2(truth.weight / initial.posterior[world].weight);
  const improvement = brier(initial.estimate, confirmation) - brier(state.estimate, confirmation);
  const family = state.posterior.filter(p => p.family === truth.family);
  const cost = last.cost, hours = history.flatMap(b => b.manifest.selected).map(r => r.design.steps);
  return { strategy: spec.strategy, seed: spec.seed, world, budget: spec.compute, cost,
    overhead: state.costs.acquisition, pairs: hours.length, remaining: state.remaining.compute,
    hours: sum(hours), bits: info, bitsPerSimulationHour: info / sum(hours), bitsPerBudget: info / budget,
    predictionPerCost: improvement / cost, parameterError: Math.abs(truth.config.reviewFactor -
      sum(state.posterior.map(p => p.weight * p.config.reviewFactor))),
    familyMass: sum(family.map(p => p.weight)), discrepancyDetected: Number(state.discrepancies.length > 0),
    identifiedAt: first < 0 ? null : state.trajectory[first].cost,
    regretReduction: regret(initial) - regret(state), rareDiscovery: Number((state.observations.quiet ?? []).some(r => r.rare) ||
      (state.observations.brief ?? []).some(r => r.rare)), transferBrier: brier(state.estimate, confirmation),
    correct: Number(state.recommendation === optimal), selection: history.flatMap(b => b.completed.map(r => r.id)) };
}

// Counterfactual reuse is only a wall-clock optimization. Each method pays
// for every selected worker pair and its own scoring pass, cached or not.
export async function benchmark(evidence, run, options) {
  const grade = await enterpriseGrader(run);
  const rows = [], heldOut = [];
  for (const [world, { config }] of evidence.body.prior.worlds.entries()) {
    const frozen = [];
    for (const seed of [2101, 2102, 2103]) {
      const tape = new Map();
      for (const strategy of strategies) {
        // The controls must not use the adaptive posterior to prune their designs.
        const fixed = ["random", "lhs", "factorial"].includes(strategy);
        const spec = protocol({ strategy, seed, compute: budget, batch: 1, ...(fixed && { minInformation: 0 }) });
        const report = await research(evidence, spec, async ({ design }, cell) => {
          const key = `${design.id}:${cell.environmentSeed}`;
          if (!tape.has(key)) tape.set(key, await grade({ design, world: config }, cell));
          return tape.get(key);
        }, { source: options.source, signal: options.signal });
        frozen.push(report);
      }
    }
    const cells = panel("benchmark-transfer", 732 + world, 6);
    const confirmation = [];
    for (const cell of cells) {
      options.signal?.throwIfAborted();
      confirmation.push(await grade({ design: designs.find(d => d.id === "target"), world: config }, cell));
    }
    heldOut.push({ world, cells, confirmation });
    rows.push(...frozen.map(r => metrics(evidence, r, world, confirmation)));
  }
  const summary = strategies.map(strategy => {
    const group = rows.filter(r => r.strategy === strategy);
    return { strategy, ...Object.fromEntries(Object.keys(group[0]).filter(k =>
      !["strategy", "world", "seed", "selection"].includes(k)).map(k => [k, mean(group.map(r => r[k]).filter(Number.isFinite))])),
      unidentified: group.filter(r => r.identifiedAt === null).length };
  });
  return { version: 1, evidence: evidence.fingerprint, budget, summary, rows, confirmation: digest(heldOut) };
}
