import protocol from "../../spec/empirical/intervention-protocol.json" with { type: "json" };
import { random } from "../../src/engine/util.js";
import { group, mean, quantile, sum } from "../policy/statistics.mjs";
import { pareto } from "../../public/optimization-search.js";
import { risk } from "../../public/optimization-robust.js";
import { estimate } from "./interventions.mjs";
import { arms, byBlock, channels, controlsAt, eligiblePeriod, metrics, monitor, observational, series } from "./pilot-design.mjs";

const interval = (xs, tail = .05) => [quantile(xs, tail), quantile(xs, 1 - tail)];
const sign = s => s.direction === "max" ? 1 : -1;
const summarize = xs => ({ mean: mean(xs), interval: interval(xs) });
const record = (xs, f) => Object.fromEntries(xs.map(k => [k, f(k)]));
const diffs = xs => xs.slice(1).map((v, i) => v - xs[i]);
const probability = (xs, f) => mean(xs.map(x => Number(f(x))));

// Compare each exposed unit only with contemporaneously eligible controls.
// The fully treated tail of a wedge has no identifying comparisons.
function contrasts(s, plan, rows, arm, metric) {
  const values = new Map(rows.map(r => [r.id, r]));
  const units = new Map(s.units.map(u => [u.id, u]));
  const results = [], threats = [];
  for (const block of byBlock(plan.assignment)) {
    const entries = [];
    for (const treated of block) {
      const start = treated.sequence.indexOf(arm);
      if (start < 0) continue;
      const x = units.get(treated.id), pre = x.before[metric], post = values.get(x.id);
      for (let t = start; t < s.post; t++) {
        if (treated.sequence[t] !== arm) continue;
        if (!eligiblePeriod(s, t)) continue;
        const donors = controlsAt(s.design, block, t, units);
        if (!donors.length) {
          if (s.design !== "wedge") threats.push("no untreated comparison");
          continue;
        }
        const synthetic = s.design === "synthetic";
        const control = f => sum(donors.map(a => a.weight * f(values.get(a.id), units.get(a.id))));
        const adoption = post.adoption[t] - control(r => r.adoption[t]);
        const trend = mean(diffs(pre)) - control((_, u) => mean(diffs(u.before[metric])));
        let effect = post.values[metric][t] - control(r => r.values[metric][t]);
        if (["staggered", "wedge", "did", "synthetic"].includes(s.design)) {
          // Use the existing event-time/synthetic estimator with a single
          // post cell. Never use already exposed units as controls.
          const panel = [treated, ...donors].map(a => {
            const u = units.get(a.id), r = values.get(a.id);
            return { ...u, values: [...u.before[metric], ...r.values[metric].slice(0, start), r.values[metric][t]],
              exposure: a === treated ? s.baseline + start : null, adoption: a === treated ? r.adoption[t] : 0 };
          });
          const result = estimate({ version: 1, kind: "agents", design: synthetic ? "synthetic" : "event",
            outcome: metric, units: panel, origin: plan.baselineStart, period: s.period, risks: s.risks }, s.seed);
          if (observational(s.design) && metric === s.primary && result.diagnostics[0].preRms > s.preFitLimit)
            threats.push(synthetic ? "poor donor fit" : "nonparallel leads");
          effect = result.effect;
        }
        entries.push({ effect, adoption, trend: trend * (t - start + 1), cohort: start, lag: t - start });
      }
    }
    if (!entries.length) threats.push("empty block");
    else results.push({ block: block[0].block, stratum: block[0].stratum, entries,
      ...record(["effect", "adoption", "trend"], k => mean(entries.map(e => e[k]))) });
  }
  return { results, threats };
}

export function analyze(s, plan, observations) {
  const { rows, flags, links = [] } = observations;
  if (!Array.isArray(flags) || !flags.every(k => typeof k === "string")) throw Error("Missing identification review");
  const ids = new Set(plan.assignment.map(a => a.id));
  if (!Array.isArray(links) || links.some(l => !channels.includes(l.channel) || !ids.has(l.from) || !ids.has(l.to) || l.from === l.to))
    throw Error("Invalid post-assignment exposure");
  const compliance = monitor(s, plan, rows, true);
  const reasons = new Set([...plan.threats, ...flags]);
  if (links.length) reasons.add("observed cross-unit exposure");
  if (plan.power.blocks < 2) reasons.add("no independent replication");
  if (observational(s.design)) {
    const uptake = new Map(rows.map(r => [r.id, r.adoption]));
    for (const { id, sequence } of plan.assignment) {
      if (sequence.some((arm, t) => Boolean(arm) !== (uptake.get(id)[t] > 0)))
        reasons.add("observed exposure differs from frozen onset or donor status");
    }
  }
  if (reasons.size) return { status: "unsupported", reasons: [...reasons], compliance, estimates: null };
  const results = s.alternatives.map((_, i) => record(metrics(s), k => {
    const { results, threats } = contrasts(s, plan, rows, i + 1, k);
    for (const threat of threats) reasons.add(threat);
    return results;
  }));
  if (reasons.size) return { status: "unsupported", reasons: [...reasons], compliance, estimates: null };
  const rng = random(s.seed);
  const blocks = results[0][s.primary];
  const strata = Object.values(group(series(blocks.length, i => i), i => blocks[i].stratum, rows => rows));
  if (strata.some(xs => xs.length < 2))
    return { status: "unsupported", reasons: ["insufficient blocks within stratum"], compliance, estimates: null };
  const indices = series(protocol.resamples, () => strata.flatMap(xs => xs.map(() => xs[Math.floor(rng() * xs.length)])));
  const estimates = results.map(blocks => record(metrics(s), k => {
    const xs = blocks[k], effect = mean(xs.map(b => b.effect)), firstStage = mean(xs.map(b => b.adoption));
    const samples = indices.map(ix => mean(ix.map(j => xs[j].effect)));
    const uptake = indices.map(ix => mean(ix.map(j => xs[j].adoption)));
    const iv = ["cluster", "pairs"].includes(s.design) && s.exclusion === true && s.monotonicity === true &&
      rows.every(row => row.adoption.every(v => v === row.adoption[0] && [0, 1].includes(v))) &&
      uptake.every(v => v > 0) && quantile(uptake, .025) >= protocol.minimumFirstStage;
    const split = (rows, key) => group(rows, r => r[key], subset => mean(subset.map(b => b.effect)));
    const cells = xs.flatMap(b => b.entries);
    return { effect, interval: interval(samples, .025), samples, firstStage,
      complier: iv ? { effect: effect / firstStage, interval: interval(samples.map((x, i) => x / uptake[i]), .025) } : null,
      trend: mean(xs.map(b => b.trend)), strata: split(xs, "stratum"), cohorts: split(cells, "cohort"), lags: split(cells, "lag") };
  }));
  return { status: observational(s.design) ? "conditional" : "estimated", reasons: [], compliance, estimates };
}

export function rank(s, draws) {
  const policies = arms(s).map(({ id }, i) => {
    const points = draws.map(d => ({ stratum: JSON.stringify([d.stratum, d.family, d.adoption, d.burden, d.demand, d.parameter]),
      weight: 1, delta: sign(s) * d.effects[i][s.primary] }));
    const { worst, cvar, expected, regression } = risk(points, { tail: .1, tolerance: 0 });
    const regrets = draws.map((d, j) => Math.max(...d.effects.map(e => sign(s) * e[s.primary])) - points[j].delta);
    const violation = mean(draws.map(d => d.violation[i]));
    return { id, means: { expected, worst, cvar, regression, violation, regret: mean(regrets) },
      top: probability(regrets, x => x === 0), robust: worst >= s.minimumEffect &&
        violation <= protocol.maximumViolationProbability && probability(regrets, x => x === 0) >= protocol.minimumRankAgreement };
  });
  const frontier = pareto(policies, ["expected", "cvar", "violation", "regret"].map(metric =>
    ({ metric, direction: ["expected", "cvar"].includes(metric) ? "max" : "min" }))).map(p => p.id);
  const order = policies.toSorted((a, b) => a.means.regret - b.means.regret).map(p => p.id);
  return { policies, frontier, order, stable: policies.some(p => p.robust) };
}

export function evaluate(s, frozen, observations) {
  const { plan, draws, ranking } = frozen;
  const analysis = analyze(s, plan, observations);
  const { estimates, compliance, status } = analysis;
  const primary = s.primary;
  const comparisons = s.alternatives.flatMap(({ id }, i) => metrics(s).map(metric => {
    const d = draws.filter(d => d.nominal);
    const predicted = summarize(d.map(r => r.effects[i + 1][metric]));
    const levels = [0, i + 1].map(j => summarize(d.map(r => r.outcomes[j][metric])));
    const base = { id, metric, predicted, levels };
    if (!estimates) return { ...base, observed: null };
    const { samples, ...observed } = estimates[i][metric];
    const error = x => mean(samples.map(y => Math.abs(x - y)));
    const strata = Object.entries(observed.strata).map(([name, actual]) => ({ name, actual,
      predicted: mean(d.filter(r => r.stratum === name).map(r => r.effects[i + 1][metric])) }));
    return { ...base, observed, strata, bias: predicted.mean - observed.effect, mae: error(predicted.mean),
      zero: error(0), trend: error(observed.trend),
      direction: probability(samples, x => Math.sign(x) === Math.sign(predicted.mean)),
      coverage: probability(samples, x => x >= predicted.interval[0] && x <= predicted.interval[1]) };
  }));
  let decision = null;
  const reasons = new Set([...frozen.reasons, ...analysis.reasons]);
  if (compliance.violations.length) reasons.add("safety stop");
  if (status === "conditional") reasons.add("conditional on observational assumptions");
  if (estimates) {
    const choice = arms(s).findIndex(a => a.id === ranking.order[0]);
    const values = series(protocol.resamples, j => [0, ...estimates.map(e => sign(s) * e[primary].samples[j])]);
    const order = ranking.order.map(id => arms(s).findIndex(a => a.id === id));
    const regret = i => mean(values.map(xs => Math.max(...xs) - xs[i]));
    const trend = [0, ...estimates.map(e => sign(s) * e[primary].trend)];
    decision = { regret: regret(choice), retain: regret(0), trend: regret(trend.indexOf(Math.max(...trend))),
      agreement: probability(values, xs => order.every((v, i) => !i || xs[order[i - 1]] >= xs[v])) };
    if (decision.agreement < protocol.minimumRankAgreement || decision.regret > Math.min(decision.retain, decision.trend))
      reasons.add("unstable ranking or excess regret");
    for (const c of comparisons.filter(c => c.metric === primary)) {
      if (c.mae > Math.min(c.zero, c.trend)) reasons.add("behind a decision baseline");
      if (c.direction < protocol.minimumDirection || c.coverage < protocol.minimumCoverage90)
        reasons.add("direction or predictive uncertainty failed");
    }
  }
  const safety = { ...compliance, violations: compliance.violations.map(({ t, metric, value, maximum }) =>
    ({ t, metric, value, maximum })) };
  return { status, comparisons, compliance: safety, decision, reasons: [...reasons], recommendation: null };
}
