import { bootstrap, group, mean, quantile, sum } from "../policy/statistics.mjs";
import { seedFor } from "../../public/forecast/sampling.js";

const estimators = {
  randomized: ["Random assignment within independent blocks; no spillover across blocks",
    "Intention to treat, not an effect of adoption among compliers"],
  staggered: ["Parallel untreated trends by cohort, no anticipation, not-yet or never treated controls",
    "Equal block weights, then equal treated-period weights; no adjustment for time-varying selection"],
  event: ["Parallel untreated trends, no anticipation and stable composition",
    "Event-time contrasts use the last untreated period; varying cohort support"],
  interrupted: ["Stable linear pre-trend and no simultaneous change",
    "Extrapolates the pre-trend without a control; sensitive to serial shocks"],
  synthetic: ["Unexposed donors, frozen convex donor weights and stable untreated relationship",
    "Weights must be chosen independently of post-period outcomes; poor pre-fit invalidates extrapolation"],
};
const kinds = ["runners", "review", "merge", "dependencies", "agents", "centralization"];

function trend(pre) {
  const x = (pre.length - 1) / 2, y = mean(pre);
  const slope = sum(pre.map((v, i) => (i - x) * (v - y))) / sum(pre.map((_, i) => (i - x) ** 2));
  return i => y + slope * (i - x);
}

// All series have the same equally spaced time axis. The independent unit
// for uncertainty is the rollout block, never the individual event or team.
export function estimate(study, seed) {
  const { design, units, version, kind, outcome, origin, period, risks } = study;
  const n = units?.[0]?.values?.length;
  if (version !== 1 || !kinds.includes(kind) || !Object.hasOwn(estimators, design) ||
      !outcome || !Number.isFinite(origin) || !(Number.isFinite(period) && period > 0) ||
      !["sharedInfrastructure", "spillovers", "anticipation", "concurrentChanges", "confounders"]
        .every(key => Array.isArray(risks?.[key])) ||
      !n || new Set(units.map(u => u.id)).size !== units.length || units.some(u =>
        !u.id || !u.block || u.values.length !== n || !u.values.every(Number.isFinite) ||
        !Number.isFinite(u.adoption) || u.adoption < 0 || u.adoption > 1 ||
        (u.exposure === null ? u.adoption !== 0 : !Number.isSafeInteger(u.exposure) || u.exposure < 1 || u.exposure >= n)))
    throw new Error("Invalid intervention study");
  const [assumptions, limitations] = estimators[design];
  const effects = [], diagnostics = [], treated = units.filter(u => u.exposure !== null);
  if (!treated.length) throw new Error("Missing exposed population");
  for (const unit of treated) {
    const t = unit.exposure, pre = unit.values.slice(0, t);
    const controls = units.filter(c => c.block === unit.block && c.id !== unit.id);
    const line = design === "interrupted" && t >= 3 ? trend(pre) : null;
    const donors = controls.filter(c => c.exposure === null);
    if (design === "synthetic" && (donors.some(c => !Number.isFinite(c.weight) || c.weight < 0) ||
        Math.abs(sum(donors.map(c => c.weight)) - 1) > 1e-8)) throw new Error("Invalid synthetic control weights");
    const contrasts = [];
    for (let i = 0; i < n; i++) {
      const eligible = controls.filter(c => c.exposure === null ||
        ["staggered", "event"].includes(design) && c.exposure > Math.max(i, t));
      let counterfactual;
      if (design === "interrupted") counterfactual = line?.(i);
      else if (design === "synthetic") counterfactual = sum(donors.map(c => c.weight * c.values[i]));
      else if (eligible.length) counterfactual = design === "randomized" ? mean(eligible.map(c => c.values[i])) :
        pre.at(-1) + mean(eligible.map(c => c.values[i] - c.values[t - 1]));
      if (!Number.isFinite(counterfactual)) continue;
      const effect = unit.values[i] - counterfactual;
      if (i < t) contrasts.push(effect);
      else effects.push({ block: unit.block, cohort: t, stratum: unit.stratum ?? "all", lag: i - t, effect });
    }
    diagnostics.push({ prePeriods: t, preGap: mean(contrasts), adoption: unit.adoption,
      preRms: contrasts.length ? Math.sqrt(mean(contrasts.map(x => x ** 2))) : null, leads: contrasts });
  }
  const blocks = Object.values(group(effects, r => r.block, rows => mean(rows.map(r => r.effect))));
  const total = treated.reduce((s, u) => s + n - u.exposure, 0);
  const threats = Object.entries(risks).filter(([, list]) => list.length).map(([name]) => name);
  const status = effects.length !== total ? "unsupported" : threats.length || blocks.length < 2 ? "inconclusive" : "estimated";
  const summarize = key => group(effects, r => r[key], rows => ({ n: rows.length, effect: mean(rows.map(r => r.effect)) }));
  return { design, kind, outcome, assumptions, limitations, status, diagnostics, threats,
    exposureAt: Math.min(...treated.map(u => origin + period * u.exposure)), blocks: blocks.length,
    effect: status === "unsupported" ? null : mean(blocks), interval: status === "unsupported" ? null : bootstrap(blocks, seed),
    dynamics: summarize("lag"), cohorts: summarize("cohort"), heterogeneity: summarize("stratum") };
}

export function compareEffects(study, predictions, cutoff, seed) {
  const observed = estimate(study, seedFor(seed, "effect"));
  if (observed.exposureAt < cutoff) throw new Error("Intervention leaked into calibration");
  if (!predictions.length || predictions.some(p => ![p.without, p.with].every(Number.isFinite)))
    throw new Error("Missing paired forecasts");
  const effects = predictions.map(p => p.with - p.without);
  const predicted = mean(effects);
  return { observed, predicted, without: mean(predictions.map(p => p.without)), with: mean(predictions.map(p => p.with)),
    predictiveInterval: [.025, .975].map(q => quantile(effects, q)),
    error: observed.effect == null ? null : predicted - observed.effect,
    sameDirection: observed.effect == null ? null : Math.sign(predicted) === Math.sign(observed.effect) };
}
