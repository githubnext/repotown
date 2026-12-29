import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { isMain } from "../src/is-main.mjs";
import { estimate } from "../src/engine/campaign-analysis.js";
import { securityTrial } from "../src/engine/campaign-portfolio.js";
import { frontier, mean } from "../src/engine/experiment-statistics.js";
import { calibrateCampaigns } from "./empirical/campaign-evidence.mjs";
import { readiness } from "./empirical/pilot-design.mjs";
import { resolveStudy } from "../public/studies.js";
import recipe from "../public/cracktro/studies/security-campaigns.json" with { type: "json" };
import { runTrials } from "./study.mjs";

const experiment = "security-campaigns";
const map = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const policies = map(Object.keys(recipe.arms), name => ({ experiment, ...recipe.arms[name] }));
const pairs = {
  Continuous: "The Annual Pen Test", Benign: "Benign annual", "Repair capacity": "The Findings Avalanche",
  Reserved: "The Campaign Collision", "Independent sources": "The False Assurance", "Full shifts": "The Always-On Enterprise",
  "The Security Dividend": "Continuous", Hybrid: "Continuous", "The Invisible Campaign": "Continuous",
  Human: "Continuous", Supervised: "Continuous", "No engagement": "Continuous",
};
const outcomes = ["customerExposure", "securityDebt", "findings", "verified", "damage", "transferred", "cost",
  "effectiveCoverage", "independentCoverage", "maintenanceBacklog", "product", "repairGrowth", "validationGrowth"];

export async function securityRuns(record, jobs = 3) {
  const { design, url } = await resolveStudy(experiment);
  assert.deepEqual(record.policies, policies);
  assert.deepEqual(record.seeds, design.seeds.map(String));
  assert.equal(record.steps, design.steps);
  assert.equal(record.reference, recipe.reference);
  const rows = await runTrials(design, url, jobs);
  return map(Object.keys(policies), arm => design.seeds.map(seed => {
    const matches = rows.filter(r => r.arm === arm && r.seed === seed);
    assert.equal(matches.length, 1);
    const [{ state, position }] = matches;
    assert.equal(position.step, design.steps);
    assert.equal(state.month, design.steps);
    assert(Object.values(state).every(Number.isFinite));
    return { seed: String(seed), metrics: state };
  }));
}

export function securityReport(runs) {
  const comparisons = map(Object.keys(pairs), arm => {
    const reference = pairs[arm], base = runs[reference];
    assert.equal(runs[arm].length, base.length);
    assert.equal(new Set(base.map(r => r.seed)).size, base.length);
    const changes = map(outcomes, key => estimate(runs[arm].map(({ seed, metrics }, i) => {
      assert.equal(seed, base[i].seed);
      assert.equal(metrics.arrivals, base[i].metrics.arrivals);
      assert.equal(metrics.available, base[i].metrics.available);
      return metrics[key] - base[i].metrics[key];
    })));
    return { reference, changes };
  });
  const candidates = ["Continuous", "Hybrid", "The Security Dividend", "The False Assurance", "Independent sources",
    "Human", "Supervised"].map(arm => ({ arm, means: map(outcomes, key => mean(runs[arm].map(r => r.metrics[key]))) }));
  const base = candidates[0];
  const feasible = candidates.filter(({ means: r }) => r.repairGrowth <= 0 && r.validationGrowth <= 0 &&
    r.customerExposure <= base.means.customerExposure && r.product >= .9 * base.means.product);
  return { comparisons, candidates,
    envelope: frontier(feasible, ({ means: r }) => [r.customerExposure, r.cost, -r.product]).map(r => r.arm) };
}

function run(seed, config, months = 12) {
  const model = securityTrial(seed, config);
  for (let i = 0; i < months; i++) model.step();
  return model.read();
}

export function supplemental() {
  const scale = ["equal", "demand"].map(policy => {
    const r = run(313, { policy, repositories: 10000 }, 1);
    return { policy, ...map(["repositories", "credits", "cost", "effectiveCoverage", "authorized", "assessments",
      "customerExposure", "securityDebt", "product"], k => r[k]) };
  });
  const stress = [809, 811, 821].map(seed => {
    const config = { pressure: "systemic", repositories: 20, telemetry: 65, lag: 2 };
    const annual = run(seed, { ...config, interval: 52 }), continuous = run(seed, config);
    assert.equal(annual.arrivals, continuous.arrivals);
    return { seed, config, annual: annual.customerExposure, continuous: continuous.customerExposure,
      outstanding: continuous.securityDebt };
  });
  const seeds = [617, 619, 631];
  const capacity = map(["agents", "validators", "engineers", "hosted", "verifiers"], key => {
    let previous;
    return [1, 3, 6, 10].map(units => {
      const panel = seeds.map(seed => run(seed, { [key]: units }));
      const metric = key === "verifiers" ? "verified" : "customerExposure";
      const change = previous ? estimate(panel.map((row, i) => row[metric] - previous[i][metric])) : null;
      previous = panel;
      return { units, metric, change, mean: mean(panel.map(row => row[metric])),
        cost: mean(panel.map(row => row.cost)), backlog: mean(panel.map(row => row.repairBacklog)) };
    });
  });
  const metrics = ["findings", "assessments"];
  const training = run(607, { telemetry: 75 }, 3);
  const { fit, decision } = calibrateCampaigns({ summaries: map(metrics, key => ({ observed: 1, estimate: training[key] })) },
    { bounds: { telemetry: [73, 77] }, seed: "security-screen", trials: 5 }, params => run(607, params, 3));
  const heldOut = run(613, { telemetry: 75 }, 3), predicted = run(613, fit.parameters, 3);
  const gates = readiness({ period: 168, post: 52, primary: "customerExposure",
    safety: [{ metric: "product" }, { metric: "securityDebt" }] },
  ["continuous", "systemic"].map(stratum => ({ archetype: "security-campaigns", scope: "enterprise",
    coverage: "partial", regime: stratum, stratum })));
  return { scale: { name: "The Ten Thousand Repositories", seed: 313, months: 1, rows: scale }, stress,
    saturation: { seeds, capacity },
    syntheticCalibration: { fit, validation: map(metrics, k => ({ predicted: predicted[k], actual: heldOut[k] })) },
    gates, decision };
}

if (isMain(import.meta.url)) {
  const { pack, saveExperiment } = await import("../src/studies/legacy-archive.mjs");
  const metadata = { id: recipe.id, question: recipe.question, node: process.version, steps: recipe.steps,
    commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), seeds: recipe.seeds.map(String),
    reference: recipe.reference, policies };
  const runs = await securityRuns(metadata);
  const report = securityReport(runs);
  if (process.argv[2] === "archive") saveExperiment(pack({ ...metadata, report, supplementary: supplemental() }, runs));
  else console.log(JSON.stringify({ ...report, ...supplemental() }, null, 2));
}
