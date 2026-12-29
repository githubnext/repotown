import { frontier, mean, sum } from "../engine/modules/experiment-statistics.js";
import { fields, freeze, whole } from "../engine/modules/playbooks/manifest.js";
import { oneOf } from "../engine/modules/util.js";
import { seedFor, uniforms } from "../forecast/sampling.js";
import { designs, fidelities, policies, questions } from "./enterprise.js";
import { condition, entropy, expectation, information, regression, simultaneous } from "./information.js";

export const strategies = ["random", "lhs", "factorial", "uncertainty", "information", "decision", "multifidelity", "hybrid"];
export const priorities = ["prediction", "causal", "policy", "falsification"];
export const defaults = freeze({ version: 1, seed: 614, compute: 128, empirical: 0, confirmation: 0, batch: 2, maxLooks: 8,
  questions: Object.keys(questions), refinements: 0, stopOnDecision: false,
  precision: .2, minInformation: .001, utilityCost: .0001, threshold: .7, priority: "policy", strategy: "hybrid" });

export function protocol(input) {
  fields(input, Object.keys(defaults), "research");
  const s = { ...defaults, ...input };
  if (s.version !== 1) throw Error("Expected v1 research protocol");
  for (const k of ["seed", "compute", "empirical"]) whole(s[k], 0, 0xffffffff, k);
  whole(s.batch, 1, 2, "batch");
  whole(s.maxLooks, 1, 512, "maxLooks");
  whole(s.confirmation, 0, 512, "confirmation");
  whole(s.refinements, 0, 64, "refinements");
  if (!Array.isArray(s.questions) || !s.questions.length || new Set(s.questions).size !== s.questions.length ||
      !s.questions.every(q => Object.hasOwn(questions, q)) || typeof s.stopOnDecision !== "boolean")
    throw Error("Expected distinct registered research questions and a decision stopping flag");
  if (s.confirmation * 2 * fidelities.full.cost > s.compute) throw Error("Confirmation exceeds compute budget");
  for (const k of ["precision", "threshold", "minInformation", "utilityCost"])
    if (!Number.isFinite(s[k]) || s[k] < 0 || s[k] > 1) throw Error(`Invalid ${k}`);
  if (!s.precision || !s.threshold || s.threshold === 1) throw Error("Missing precision or decision margin");
  oneOf(s.priority, priorities, "research priority");
  oneOf(s.strategy, strategies, "acquisition strategy");
  return freeze(s);
}

const probability = (samples, key) => (.5 + sum(samples.map(r => r[key]))) / (1 + samples.length);
const sd = xs => {
  const center = mean(xs);
  return Math.sqrt(mean(xs.map(v => (v - center) ** 2)));
};
const feature = (d, w) => [1, d.config.demand / 60, d.config.orgs / 4, d.steps / 4,
  Number(w.correlated), w.reviewFactor, Number(d.config.infrastructure === "dedicated"),
  (d.config.capacity ?? 8) / 8];

// Equal traffic per reviewer, one M/M/1 queue per organization. The worker
// instead has heterogeneous arrivals, failed checks and finite shifts.
function queueScreen(target, body) {
  const { demand, orgs } = target.config;
  const samples = body.responses.find(r => r.id === target.id).samples;
  const weights = body.prior.worlds.map(w => w.weight);
  const estimates = body.prior.worlds.map(({ config }) => {
    const rho = demand * (79.5 + policies.expand * 74.5) * config.reviewFactor / (3600 * orgs);
    if (rho >= 1) throw Error("No stationary review queue for this target");
    return orgs * rho / (1 - rho);
  });
  const errors = body.seeds.map((_, j) => expectation(weights, samples.map((xs, i) => estimates[i] - xs[j].queue)));
  return { estimates, bias: mean(errors), se: sd(errors) / Math.sqrt(errors.length - 1) };
}

// Leave the target configuration out entirely; the worker, not this model,
// supplies both response likelihoods and all subsequent observations.
export function screens(body) {
  const rows = body.responses.flatMap(({ id, samples }) => samples.map((xs, i) => {
    const d = designs.find(d => d.id === id), world = body.prior.worlds[i].config;
    return { id, x: feature(d, world), y: mean(xs.map(r => r.win)) };
  }));
  const predict = regression(rows.filter(r => r.id !== "target"), .08);
  const errors = rows.filter(r => r.id === "target").map(r => predict(r.x).estimate - r.y);
  const surrogate = { bias: mean(errors), rmse: Math.sqrt(mean(errors.map(e => e ** 2))), n: errors.length };
  const byDesign = Object.fromEntries(designs.map(d => {
    const predictions = body.prior.worlds.map(w => predict(feature(d, w.config)));
    return [d.id, { predictions, extrapolation: predictions.some(p => p.extrapolation),
      spread: sd(predictions.map(p => p.estimate)), uncertainty: mean(predictions.map(p => p.sd)) }];
  }));
  const target = designs.find(d => d.id === "target");
  const stress = { ...target, config: { ...target.config, demand: 100 } };
  return { surrogate: { ...surrogate, stress: predict(feature(stress, body.prior.worlds[0].config)) },
    queue: queueScreen(target, body), byDesign };
}

function likelihood(samples) {
  return samples.map(xs => probability(xs, "signal"));
}

export function observeEvidence(evidence, spec, history) {
  const { prior, responses } = evidence.body;
  let weights = prior.worlds.map(w => w.weight);
  const costs = { acquisition: 0, simulation: 0, empirical: 0, reserved: 2 * spec.confirmation * fidelities.full.cost };
  const observations = Object.fromEntries(designs.map(d => [d.id, []]));
  const trajectory = [];
  const target = likelihood(responses.find(r => r.id === "target").samples);
  const regret = w => expectation(w, target.map(p => Math.max(spec.threshold, p))) -
    Math.max(spec.threshold, expectation(w, target));
  trajectory.push({ cost: 0, entropy: entropy(weights), regret: regret(weights) });
  for (const batch of history) {
    costs.acquisition += batch.overhead;
    for (const { id, result, seed } of batch.completed) {
      const d = designs.find(d => d.id === id);
      const p = batch.manifest.selected.find(r => r.id === id).score.likelihood;
      observations[id].push({ seed, ...result, forecast: expectation(weights, p) });
      weights = condition(weights, p, result.signal);
      costs.simulation += d.cost;
    }
    trajectory.push({ cost: costs.simulation + costs.acquisition, entropy: entropy(weights), regret: regret(weights) });
  }
  const parameter = prior.worlds.map(w => w.config.reviewFactor);
  const families = prior.worlds.map(w => w.config.correlated ? "synchronized" : "staggered");
  const estimate = expectation(weights, target);
  const direct = diagnostics(observations.target, spec).win;
  const decisionBound = spec.stopOnDecision && direct && (direct.lower > spec.threshold || direct.upper < spec.threshold);
  const posterior = prior.worlds.map(({ config }, i) => ({ config, family: families[i], weight: weights[i] }));
  const unresolved = spec.questions.filter(k => designs.some(d => d.question === k &&
    !diagnostics(observations[d.id], spec).resolved));
  return { version: 1, evidence: evidence.fingerprint, posterior, weights, families, parameter, target, estimate,
    identifiability: { reviewSD: Math.sqrt(expectation(weights, parameter.map(x => (x - expectation(weights, parameter)) ** 2))),
      synchronized: expectation(weights, families.map(f => Number(f === "synchronized"))) },
    policies, recommendation: (decisionBound ? direct.estimate : estimate) > spec.threshold ? "expand" : "current",
    decisionBound: !!decisionBound, unresolved, observations, trajectory,
    costs, remaining: { compute: spec.compute - costs.simulation - costs.acquisition - costs.reserved, empirical: spec.empirical - costs.empirical },
    applicability: "Synthetic capacity study only; abstain from deployment", multiplicity: history.flatMap(b => b.completed).length };
}

function acquisition(state, spec, d, samples, overhead) {
  const { weights, parameter, families, target } = state;
  const inputs = { weights, parameter, families, prediction: target,
    utilities: [weights.map(() => spec.threshold), target], cost: spec.utilityCost * (d.cost + overhead) };
  const p = likelihood(samples);
  const score = information({ ...inputs, likelihood: p });
  // Delete the same seed across all model families, preserving matched noise.
  const jackknife = samples[0].map((_, j) => information({ ...inputs,
    likelihood: likelihood(samples.map(xs => xs.filter((_, k) => k !== j))) }));
  const se = key => Math.sqrt(jackknife.length - 1) * sd(jackknife.map(row => row[key]));
  const familyRate = family => {
    const w = weights.map((v, i) => families[i] === family ? v : 0);
    return sum(w) ? expectation(w, p) / sum(w) : null;
  };
  const wins = samples.map(xs => probability(xs, "win"));
  const sensitivity = Math.max(...p.flatMap((v, i) => p.map((u, j) =>
    families[i] === families[j] && parameter[i] !== parameter[j] ? Math.abs(v - u) / Math.abs(parameter[i] - parameter[j]) : 0)));
  return { ...score, informationSE: se("information"), evsiSE: se("evsi"), likelihood: p,
    disagreement: Math.abs(familyRate("synchronized") - familyRate("staggered")), sensitivity,
    reversal: Math.min(...wins) < spec.threshold && Math.max(...wins) > spec.threshold,
    risk: expectation(weights, samples.map(xs => probability(xs, "rare"))) };
}

function diagnostics(rows, spec) {
  const n = rows.length, tests = designs.length * spec.maxLooks * 3;
  if (!n) return { n, reasons: ["uncovered"], error: null, coverage: null, resolved: false };
  const interval = key => simultaneous(rows.map(r => r[key]), tests);
  const win = interval("win"), signal = interval("signal"), rare = interval("rare");
  const error = mean(rows.map(r => r.signal - r.forecast));
  // Central 80% predictive set of a Bernoulli observation, not a confidence interval.
  const coverage = mean(rows.map(r => Number(r.signal ? r.forecast > .1 : r.forecast < .9)));
  const reasons = [];
  if (win.lower <= spec.threshold && win.upper >= spec.threshold) reasons.push("close policy comparison");
  if (sd(rows.map(r => r.delta)) > Math.abs(mean(rows.map(r => r.delta)))) reasons.push("unstable paired effect");
  if (rare.lower === 0 && rare.upper > spec.precision) reasons.push("rare-event uncertainty");
  if (n >= 2 && Math.abs(error) > .25) reasons.push("systematic forecast error");
  if (n >= 2 && coverage < .8) reasons.push("poor coverage");
  return { n, win, signal, rare, error, coverage, reasons, resolved: signal.radius <= spec.precision };
}

function distance(a, b) {
  return mean([Math.abs(a.config.demand - b.config.demand) / 42, Number(a.fidelity !== b.fidelity),
    Number(a.question !== b.question), Number(a.config.infrastructure !== b.config.infrastructure)]);
}

const objectives = row => [-row.information, -row.evsi, row.cost, row.empirical, -row.diversity,
  -row.independence, row.risk, row.time];

function portfolio(rows, state, spec, overhead) {
  // Chain rule, not a sum of marginal gains: the first observation may
  // make the second redundant even with independent simulation streams.
  const [a, b] = rows;
  let { information: bits, evsi } = a.score;
  if (b) for (const positive of [false, true]) {
    const mass = positive ? a.score.probability : 1 - a.score.probability;
    const weights = condition(state.weights, a.score.likelihood, positive);
    const next = information({ ...state, weights, likelihood: b.score.likelihood, prediction: state.target,
      utilities: [weights.map(() => spec.threshold), state.target] });
    bits += mass * next.information;
    evsi += mass * next.evsi;
  }
  return { ids: rows.map(r => r.id), information: bits, evsi, cost: overhead + sum(rows.map(r => r.design.cost)),
    empirical: 0, diversity: rows.length === 2 ? distance(rows[0].design, rows[1].design) : rows[0].novelty,
    independence: Number(spec.confirmation > 0), fidelities: [...new Set(rows.map(r => r.design.fidelity))],
    risk: Math.max(...rows.map(r => r.score.risk)), time: sum(rows.map(r => r.design.steps)) };
}

export function plan(evidence, spec, history, model = screens(evidence.body)) {
  const state = observeEvidence(evidence, spec, history);
  const { strategy, priority } = spec;
  const overhead = ["random", "factorial", "lhs"].includes(strategy) ? 1 : strategy === "hybrid" ? 4 : 3;
  const remaining = state.remaining.compute - overhead;
  const past = designs.filter(d => state.observations[d.id].length);
  const index = state.multiplicity;
  const factorial = ["quiet", "brief", "load", "rush"];
  const coordinates = [0, 1].map(j => uniforms("lhs", designs.length, j, seedFor(spec.seed, "lhs", j))[index % designs.length]);
  const decided = state.decisionBound;
  const rows = designs.map((d, i) => {
    const extra = history.flatMap(b => b.refinement?.id === d.id ? [b.refinement.samples] : []);
    const samples = evidence.body.responses.find(r => r.id === d.id).samples.map((xs, k) =>
      xs.concat(extra.map(block => block[k])));
    const score = acquisition(state, spec, d, samples, overhead);
    const stats = diagnostics(state.observations[d.id], spec);
    const novelty = past.length ? Math.min(...past.map(p => distance(p, d))) : 1;
    const screen = model.byDesign[d.id];
    const reasons = [...stats.reasons];
    if (score.informationSE >= score.information) reasons.push("noisy acquisition");
    if (score.reversal) reasons.push("ranking reversal");
    if (score.sensitivity >= .5) reasons.push("sharp transition");
    const bias = evidence.body.fidelity[d.fidelity];
    const discount = bias ? 1 / (1 + Math.abs(bias.bias) + bias.se) : 1;
    const adjusted = score.information / (1 + score.informationSE);
    const decision = score.evsi / (1 + score.evsiSE);
    const focus = { prediction: score.predictiveReduction, policy: decision,
      causal: ["effect", "rank"].includes(d.question) ? adjusted : score.parameterReduction,
      falsification: score.discrimination }[priority];
    const uncertainty = score.probability * (1 - score.probability);
    const cost = d.cost + overhead;
    const urgency = (1 + Math.abs(stats.error ?? 0) + Number(score.reversal) + Number(reasons.includes("unstable paired effect")) +
      Number(reasons.includes("rare-event uncertainty"))) / Math.sqrt(1 + stats.n);
    const gain = {
      random: seedFor("random", spec.seed, index, d.id) / 2 ** 32,
      lhs: -Math.abs(coordinates[0] - (d.config.demand - 30) / 42) - Math.abs(coordinates[1] - (d.steps - 2) / 2),
      factorial: factorial.includes(d.id) ? -((factorial.indexOf(d.id) - index % 4 + 4) % 4) : -4 - i,
      uncertainty: uncertainty * urgency, information: adjusted, decision: decision - spec.utilityCost * cost,
      multifidelity: adjusted * discount / cost,
      hybrid: (focus + .05 * adjusted) * urgency * discount *
        (1 + novelty + (screen.extrapolation ? 0 : screen.spread / (1 + model.surrogate.rmse))) / cost,
    }[strategy];
    const rejection = decided ? "decision bound reached" : !spec.questions.includes(d.question) ? "outside research scope" :
      stats.n >= spec.maxLooks ? "replication limit" : stats.resolved ? "precision reached" :
      d.cost > remaining ? "insufficient budget" : strategy === "factorial" && !factorial.includes(d.id) ? "off grid" :
        score.information < spec.minInformation && d.question !== "rare" ? "insufficient information" :
      strategy === "decision" && score.net <= 0 ? "sampling not worthwhile" : null;
    return { id: d.id, design: d, stats, score, screen, gain, novelty, reasons, rejection };
  }).sort((a, b) => b.gain - a.gain);
  const eligible = rows.filter(r => !r.rejection);
  const portfolios = eligible.flatMap((a, i) => [[a], ...eligible.slice(i + 1).filter(b =>
    spec.batch === 2 && a.design.cost + b.design.cost <= remaining).map(b => [a, b])])
    .map(batch => portfolio(batch, state, spec, overhead));
  const efficient = frontier(portfolios, objectives);
  for (const r of eligible) {
    const rivals = eligible.filter(b => b !== r && b.design.cost <= r.design.cost);
    if (rivals.some(b => Math.abs(b.score.information - r.score.information) <= b.score.informationSE + r.score.informationSE)) {
      r.reasons.push("uncertain frontier membership");
      if (strategy === "hybrid") r.gain *= 1 + .25 / (1 + r.stats.n);
    }
  }
  rows.sort((a, b) => b.gain - a.gain);
  eligible.sort((a, b) => b.gain - a.gain);
  const first = eligible[0];
  const batch = first ? [first] : [];
  if (first && spec.batch === 2) {
    const choices = eligible.slice(1).filter(r => {
      if (first.design.cost + r.design.cost > remaining) return false;
      if (strategy !== "decision") return true;
      const pair = portfolios.find(p => p.ids.includes(first.id) && p.ids.includes(r.id));
      return pair.evsi - first.score.evsi > r.design.cost * spec.utilityCost;
    });
    if (strategy === "hybrid") choices.sort((a, b) =>
      b.gain * (1 + distance(first.design, b.design)) - a.gain * (1 + distance(first.design, a.design)));
    if (choices.length) batch.push(choices[0]);
  }
  const stop = first ? null : decided ? "Simultaneous decision bound reached" :
    rows.some(r => r.rejection === "sampling not worthwhile") ? "Further sampling is not worthwhile" :
    rows.some(r => r.rejection === "insufficient budget") ? "Budget exhausted" :
      !state.unresolved.length ? "Predeclared precision reached" : "Available evidence cannot resolve the question";
  for (const r of rows) if (!batch.includes(r)) r.rejection ??= "lower priority or batch cost";
  const discrepancies = rows.filter(r => r.stats.n >= 2 && (Math.abs(r.stats.error) > .25 || r.stats.coverage < .8)).map(r => r.id);
  return { state: { ...state, discrepancies }, rows, efficient, overhead, selected: batch.map(r => r.id), stop,
    excluded: Object.entries(fidelities).filter(([, f]) => f.role !== "discovery").map(([id, f]) =>
      ({ id, reason: f.role === "external" ? "external review and authorization required" : "not primary evidence" })) };
}
