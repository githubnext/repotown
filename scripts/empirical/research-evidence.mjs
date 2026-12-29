import { readFileSync } from "node:fs";
import { campaignMeasurements } from "../../public/optimization.js";
import { checkOutcome, designs, enterpriseGrader, forecastManifest, panel, policies } from "../../public/research/enterprise.js";
import { enterpriseWorkload } from "../../public/cracktro/studies/enterprise-workload.js";
import { seedFor } from "../../public/forecast/sampling.js";
import { mean, sum, variance } from "../policy/statistics.mjs";
import { abc, historyMatch, posterior } from "./inference.mjs";
import { digest } from "./enterprise-validation.mjs";
import { audit, designPilot } from "./pilot-design.mjs";
import { example } from "./pilot.mjs";
import { referenceOutcomes } from "./pilot-reference.mjs";
import { analyze } from "./pilot-analysis.mjs";

const calibration = {
  study: "adequacy", seed: 64127, waves: [8], replicates: 2, trajectories: 4, particles: 12,
  cutoff: 3, generations: 2, tolerance: 2, budget: 96,
  parameters: {
    correlated: { scope: "enterprise", distribution: "choice", values: [false, true], initial: false },
    reviewFactor: { scope: "population", distribution: "choice", values: [1, 1.6], initial: 1 },
  },
  observables: { runnerLoad: { observation: .01, structural: .01, scale: .2 },
    reviewStock: { observation: 4, structural: 4, scale: 4 } },
};

function fit(signal) {
  let calls = 0;
  function simulate(config, seed) {
    const workload = enterpriseWorkload({ ...config, demand: 30, adoption: policies.current }, seed);
    workload.advance(1800);
    const { utilization, reviewQueue } = workload.observe();
    calls++;
    return { runnerLoad: [utilization], reviewStock: [reviewQueue] };
  }
  const observed = simulate({ correlated: true, reviewFactor: 1.6 }, seedFor(calibration.seed, "prefix"));
  const history = historyMatch(calibration, observed, simulate, signal);
  const result = abc(calibration, observed, history, simulate, { signal });
  if (result.status !== "complete") throw Error(`Research calibration: ${result.status}`);
  const { mixture } = posterior(result.particles, calibration.parameters);
  const worlds = [];
  for (const { config, weight } of mixture) {
    const match = worlds.find(w => digest(w.config) === digest(config));
    if (match) match.weight += weight;
    else worlds.push({ config, weight });
  }
  return { calibration, observed, calls, worlds, particles: mixture, attempts: result.attempts };
}

// Keep the independent reference separate: its estimand is product per
// period, not a capacity-worker win. It must never reweight the particles.
function exercise() {
  const spec = example("pairs");
  const plan = designPilot(spec);
  return ["benefit", "confounded", "bottleneck"].map(scenario => {
    const { truth, ...data } = referenceOutcomes(spec, plan.assignment, scenario, spec.seed, "queues");
    const report = analyze(spec, plan, data);
    return { scenario, status: report.status, effect: report.estimates?.[0].product.effect ?? null,
      reasons: report.reasons, reference: digest(truth) };
  });
}

export function workerRevision() {
  return digest(["research/enterprise", "forecast/study", "forecast/statistics",
    ...["enterprise-workload", "runner-commons", "enterprise-capacity"].map(name => `cracktro/studies/${name}`)]
    .map(name => readFileSync(new URL(`../../public/${name}.js`, import.meta.url), "utf8")));
}

export async function prepare(run, options) {
  const prior = fit(options.signal);
  const seeds = panel("response", calibration.seed, 6);
  const spec = { maxTrials: designs.length * seeds.length * prior.worlds.length, designs, forecastManifest, policies, prior };
  const identity = { version: 1, source: options.source, spec };
  const { measure } = campaignMeasurements(identity, { response: seeds }, await enterpriseGrader(run), checkOutcome, options);
  const responses = [];
  for (const design of designs) {
    const samples = [];
    for (const { config: world } of prior.worlds)
      samples.push(await measure("response", { design, world }, design.id));
    responses.push({ id: design.id, samples });
  }
  const gate = audit();
  const implementation = workerRevision();
  const target = responses.find(r => r.id === "target").samples;
  const fidelity = Object.fromEntries(["early", "mini"].map(id => {
    const rows = responses.find(r => r.id === id).samples;
    const errors = seeds.map((_, j) => sum(prior.worlds.map((w, i) => w.weight * (rows[i][j].win - target[i][j].win))));
    return [designs.find(d => d.id === id).fidelity, { bias: mean(errors), se: Math.sqrt(variance(errors) / seeds.length) }];
  }));
  const body = { version: 1, kind: "synthetic-development", implementation, prior, seeds, responses, fidelity,
    manifest: digest([designs, forecastManifest, policies]), preparation: {
      workerPairs: spec.maxTrials, pairedUnits: sum(designs.map(d => d.cost)) * seeds.length * prior.worlds.length,
      calibrationHalfHours: prior.calls },
    gate: { fingerprint: gate.fingerprint, supportedCells: gate.supported.length }, exercise: exercise() };
  return { fingerprint: digest(body), body };
}
