import recipe from "../../public/cracktro/studies/reconstructed-enterprise.json" with { type: "json" };
import { seedFor } from "../../public/forecast/sampling.js";
import { mean, sum } from "../policy/statistics.mjs";
import { abc, globalSensitivity, historyMatch, posterior, simulationCalibration } from "./inference.mjs";
import { categories, maintenance, record } from "./predictive-metrics.mjs";

const week = 168;
const causes = categories.filter(k => k !== "unknown");

// Asset-weeks, not the number of observed failures, form the denominator.
// Pool only prefix measurements. Never infer an arrival from a workflow edit.
export function exposures(prefix, enterprise, start) {
  const assets = new Map();
  for (const e of prefix.events) {
    const o = e.objects[0];
    if (e.type === "install") {
      assets.set(o.id, { id: o.id, enterprise, organization: e.organization, repository: e.repo,
        technology: e.assetKind, population: e.population, start: Math.max(start, e.at),
        end: prefix.until, counts: record(causes, () => 0), runs: 0, failures: 0 });
    }
    const a = assets.get(e.objects.find(x => x.kind === "automation")?.id);
    if (!a || e.at < a.start) continue;
    if (e.type === "remove") a.end = e.at;
    if (e.type === "arrive" && maintenance(o) && causes.includes(e.category)) a.counts[e.category]++;
    if (e.type === "automate" && e.result) {
      a.runs++;
      if (e.result === "failure") a.failures++;
    }
  }
  return [...assets.values()].map(a => ({ ...a, weeks: (a.end - a.start) / week })).filter(a => a.weeks > 0);
}

// Exposure-weighted empirical prior means. Empty strata back off; peers
// outside the enterprise supply the technology and contributor contrasts.
export function poolHazards(asset, rows) {
  return record(causes, cause => {
    const update = (xs, parent) => (sum(xs.map(r => r.counts[cause])) + 8 * parent) / (sum(xs.map(r => r.weeks)) + 8);
    const peers = rows.filter(r => r.enterprise !== asset.enterprise);
    const root = update(peers, 0);
    const cross = ["technology", "population"].filter(k => asset[k] != null)
      .map(k => update(peers.filter(r => r[k] === asset[k]), root));
    let rate = cross.length ? mean(cross) : root;
    const local = rows.filter(r => r.enterprise === asset.enterprise);
    for (const key of ["enterprise", "organization", "repository"]) {
      if (asset[key] == null) continue;
      rate = update(local.filter(r => r[key] === asset[key] && (key === "repository" ||
        (key === "organization" ? r.repository !== asset.repository : r.organization !== asset.organization))), rate);
    }
    return rate;
  });
}

export function condition(draw, rows, enterprise, prefix) {
  const local = rows.filter(r => r.enterprise === enterprise);
  return { ...draw, assets: draw.assets.map(a => {
    const row = local.find(r => r.id === a.id);
    if (!row) return a;
    const latest = prefix.events.findLast(e => e.type === "maintain" && e.objects[0].id === a.id && e.debt === 0);
    return { ...a, hazards: poolHazards(row, rows), exposure: row.weeks,
      serviced: latest ? Math.floor((latest.at - prefix.until) / week) : a.created };
  }) };
}

export function fitPredictive(observed, simulate, seed, support, sbc = false) {
  const parameters = {};
  const choice = (scope, values) => ({ scope, distribution: "choice", values, initial: values[1] });
  if (support.linked >= 3 && support.weeks >= 8) parameters.intensity = choice("technology", [.5, 1, 1.5]);
  if (support.serviced >= 3) parameters.repair = choice("maintenance", [3, 5, 7]);
  if (!Object.keys(parameters).length) return { status: "unsupported exposures" };
  const scales = { upkeepArrivals: 1, upkeepStock: 3, dailyThroughput: 4 };
  if (parameters.repair) scales.upkeepEffort = 4;
  if (support.runs >= 8) scales.workflowFaults = 1;
  const spec = { ...recipe.calibration, seed, study: "adequacy", parameters,
    observables: record(Object.keys(scales), k => ({ scale: scales[k], observation: scales[k] ** 2 / 4,
      structural: scales[k] ** 2 })), waves: [8], particles: 6, budget: 48 };
  const history = historyMatch(spec, observed, simulate);
  const fit = abc(spec, observed, history, simulate);
  const prior = history.waves[0].results;
  const checks = { retained: history.nroy.length, sensitivity: globalSensitivity(spec, history),
    prior: record(Object.keys(scales), k => ({ observed: mean(observed[k]),
      predicted: mean(prior.map(r => r.evidence[k].predicted)) })) };
  if (sbc) checks.sbc = simulationCalibration(spec, simulate, 6).map(({ status, ranks }) => ({ status, ranks }));
  if (fit.status !== "complete") return { ...checks, status: fit.status };
  const result = posterior(fit.particles, parameters);
  const predictions = result.mixture.map((p, i) => simulate(p.config, seedFor(seed, "check", i)));
  return { status: fit.status, ...checks, ...result, predictive: record(Object.keys(scales), k =>
    sum(predictions.map((p, i) => mean(p[k]) * result.mixture[i].weight))) };
}
