import protocol from "../../spec/empirical/predictive-protocol.json" with { type: "json" };
import { bootstrap, group, mean, sum } from "../policy/statistics.mjs";
import { competitors } from "./predictive-baselines.mjs";
import { categories, energy, predictiveScore, record, uncertainty } from "./predictive-metrics.mjs";

const { targets, primary, reference, seed, minEnterprises } = protocol;
const cell = (h, mode, target) => `${mode}:${h}:${target}`;
const families = models => Object.keys(models).filter(k => !competitors.includes(k));
const blocks = (rows, f) => Object.values(group(rows, r => r.enterprise, xs => mean(xs.map(f))));
const average = (rows, f) => mean(blocks(rows, f));
const score = (row, model, key) => predictiveScore(row.models[model].map(x => x[key]), row.actual[key], row.thresholds[key]);

export function learn(rows) {
  const selection = {};
  for (const h of protocol.horizons) for (const mode of protocol.modes) {
    const panel = rows.filter(r => r.h === h && r.mode === mode);
    if (new Set(panel.map(r => r.enterprise)).size < minEnterprises) throw Error("Incomplete development panel");
    for (const key of targets) {
      const losses = record(Object.keys(panel[0].models), name => average(panel, r => score(r, name, key).crps));
      const baseline = competitors.toSorted((a, b) => losses[a] - losses[b])[0];
      const weights = record(families(panel[0].models), name => 1 / (losses[name] + .01));
      const mass = sum(Object.values(weights));
      for (const name of Object.keys(weights)) weights[name] /= mass;
      selection[cell(h, mode, key)] = { baseline, weights, losses };
    }
  }
  return selection;
}

// Systematic resampling of whole multivariate draws, not quantile averaging.
function mixture(models, weights) {
  const result = [], n = 64;
  let cumulative = 0;
  for (const [name, weight] of Object.entries(weights)) {
    const xs = models[name];
    const start = result.length;
    cumulative += weight;
    const count = Math.round(n * cumulative) - start;
    for (let i = 0; i < count; i++) result.push(xs[Math.floor((i + .5) * xs.length / count)]);
  }
  return result;
}

export function applicability(context, evidence, intervention = null) {
  const { target, h, archetype, coverage, category, regime } = context;
  const outcome = (status, reasons) => ({ version: 1, ...context, status, reasons });
  if (!targets.includes(target) || !protocol.horizons.includes(h) || !archetype || !category ||
      coverage !== "complete" || !evidence) return outcome("Unsupported", ["Missing observations or scope"]);
  if (regime === "outside") return outcome("Out of distribution", ["Peak daily external intake exceeds 50"]);
  if (evidence.failures.length) return outcome("Abstain", evidence.failures);
  if (evidence.synthetic !== true || !Number.isSafeInteger(evidence.empirical) || evidence.empirical < minEnterprises)
    return outcome("Exploratory", ["Independent synthetic and empirical transfer required"]);
  if (category !== "forecast" && !(intervention?.protocol === "portfolio-intervention-v1" &&
    intervention.observed?.status === "estimated" && intervention.sameDirection === true &&
    intervention.independent === true && intervention.category === category && intervention.gatesPassed === true))
    return outcome("Abstain", ["Independent intervention validation and policy gates required"]);
  return outcome("Supported", []);
}

function evaluate(row, selection) {
  const { h, mode, actual, models, samples } = row;
  const keys = row.measured ? targets : targets.filter(k => k !== "effort");
  const joint = record(Object.keys(models), k => energy(models[k], actual, keys));
  const metrics = record(keys, key => {
    const { baseline, weights } = selection[cell(h, mode, key)];
    const predictions = record(Object.keys(models), k => score(row, k, key));
    const augmented = { ...models, mixture: mixture(models, weights),
      hybrid: mixture(models, { [primary]: .5, [baseline]: .5 }) };
    for (const name of ["mixture", "hybrid"]) predictions[name] = score({ ...row, models: augmented }, name, key);
    return { predictions, variance: uncertainty(samples, key) };
  });
  return { ...row, metrics, joint };
}

function compare(rows, key, selection, synthetic, regime = "all") {
  const { h, mode, archetype, scope } = rows[0];
  const { baseline } = selection[cell(h, mode, key)];
  const prediction = r => r.metrics[key].predictions;
  const scores = record(Object.keys(prediction(rows[0])), model =>
    record(Object.keys(prediction(rows[0])[model]), k => average(rows, r => prediction(r)[model][k])));
  const delta = blocks(rows, r => prediction(r)[primary].crps - prediction(r)[baseline].crps);
  const a = scores[primary], b = scores[baseline], old = scores[reference];
  const failures = [];
  if (delta.length < minEnterprises) failures.push("Insufficient independent enterprises");
  if (rows.some(r => r.fit !== "complete")) failures.push("Incomplete calibration");
  if (a.coverage < protocol.minCoverage90 || a.sharpness > protocol.maxWidthRatio * b.sharpness + protocol.widthAllowance)
    failures.push("Interval coverage or width");
  if (a.crps > b.crps || a.wis > b.wis) failures.push("Behind locked baseline");
  if (key === "product" && average(rows, r => r.joint[primary] - r.joint[baseline]) > 0) failures.push("Joint stock-flow loss");
  if (key === "product" && h <= 168 && a.crps > old.crps + protocol.shortRegression) failures.push("Short-horizon regression");
  if (["effort", "arrivals"].includes(key) && h >= 672 && (!(a.observed > 0) ||
      Math.abs(a.error) > protocol.maxRelativeBias * a.observed || Math.abs(a.error) >= Math.abs(old.error) ||
      a.crps >= old.crps)) failures.push("Unresolved maintenance discrepancy");
  if (families(rows[0].models).some(k => scores[k].crps > b.crps + protocol.shortRegression))
    failures.push("Sensitive to structural alternatives");
  const interval = bootstrap(delta, seed);
  if (!interval || interval[1] > 0) failures.push("Baseline advantage not excluded");
  const context = { target: key, h, mode, archetype, scope, coverage: "complete", category: "forecast", regime };
  const assessment = applicability(context, { synthetic, empirical: synthetic ? 0 : delta.length, failures });
  const variance = record(Object.keys(rows[0].metrics[key].variance), k => average(rows, r => r.metrics[key].variance[k]));
  return { baseline, scores, difference: mean(delta), interval, skill: b.crps ? 1 - a.crps / b.crps : null,
    variance, assessment, interaction: scores.agingReliable.crps - scores.aging.crps - scores.reliable.crps + scores.hazard.crps };
}

function summarize(rows, selection, synthetic) {
  const { h, mode, scope, archetype } = rows[0];
  const keys = targets.filter(k => rows.every(r => r.metrics[k]));
  const metrics = record(keys, k => compare(rows, k, selection, synthetic));
  const energy = record(Object.keys(rows[0].joint), k => average(rows, r => r.joint[k]));
  const decomposition = record(["arrivals", "effort", "product", "throughput", "value", "resolved", "improvements",
    "recovered", "security", "rework", "failed", "debtMinutes", ...categories.flatMap(k => [`arrivals:${k}`, `effort:${k}`])],
  k => ({ actual: k.startsWith("effort") && !metrics.effort ? null : average(rows, r => r.actual[k]),
    predicted: average(rows, r => mean(r.models[primary].map(x => x[k]))) }));
  const regimes = Object.entries(group(rows, r => r.regime, xs => xs)).map(([regime, members]) => ({
    regime, enterprises: new Set(members.map(r => r.enterprise)).size,
    metrics: record(keys, k => {
      const { scores, assessment } = compare(members, k, selection, synthetic, regime);
      return { ...scores[primary], assessment };
    }),
  }));
  return { h, mode, scope, archetype, origins: rows.length, enterprises: new Set(rows.map(r => r.enterprise)).size,
    metrics, energy, decomposition, regimes };
}

export function report(rows, archive, panels, synthetic) {
  const { selection, checks } = archive.lock;
  const scored = rows.map(row => evaluate(row, selection));
  const groups = group(scored, r => JSON.stringify([r.h, r.mode, r.scope, r.archetype, r.measured]), xs => xs);
  const summaries = Object.values(groups).map(xs => summarize(xs, selection, synthetic));
  const unsupported = archive.windows.flatMap((w, i) => protocol.horizons.filter(h =>
    !rows.some(r => r.enterprise === w.enterprise && r.h === h && r.scope === w.scope && r.origin === w.origin))
    .map(h => ({ window: i, h, status: "Unsupported", reason: w.reason ?? "Insufficient follow-up or coverage" })));
  const diagnostics = archive.windows.map((w, i) => {
    const { scenario, truth } = panels[i];
    const fit = w.fit;
    const arm = scored.find(r => r.enterprise === w.enterprise && r.h === 2016 && r.mode === "generated");
    const losses = arm && record(families(arm.models), k => arm.metrics.arrivals.predictions[k].crps);
    return { scenario, truth, regime: w.regime, streams: w.streams, support: w.support, status: fit?.status ?? w.reason,
      shared: !!w.shared, prior: fit?.prior, predictive: fit?.predictive, sensitivity: fit?.sensitivity,
      correlations: fit?.correlations, marginals: fit?.marginals, losses,
      repairError: truth && fit?.marginals?.repair ? fit.marginals.repair.mean - truth.repair : null };
  });
  const failures = [...new Set(summaries.flatMap(s =>
    Object.values(s.metrics).flatMap(m => m.assessment.reasons)))];
  if (unsupported.length || !summaries.length || summaries.some(s => !s.metrics.effort)) failures.push("Incomplete observations");
  if (synthetic && !diagnostics.some(d => d.scenario === "misspecified" && d.regime === "outside"))
    failures.push("Unsupported scenario not detected");
  return { version: 1, kind: "predictive-aggregate", fingerprint: archive.fingerprint, development: archive.lock.fingerprint,
    evidence: synthetic ? "Independent synthetic" : "Empirical holdout", summaries, diagnostics, unsupported,
    sbc: checks[0]?.sbc, failures, status: "Abstain",
    limitations: [synthetic ? "Public history: six partial days, no typed maintenance or observed labor" :
      "Separate independent synthetic confirmation required", "No independent intervention validation"] };
}
