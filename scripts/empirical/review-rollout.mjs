import recipe from "../../public/cracktro/studies/calibrated-enterprise.json" with { type: "json" };
import { seedFor } from "../../public/forecast/sampling.js";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { bootstrap, mean, quantile, sum } from "../policy/statistics.mjs";
import { calibrateEnterprise } from "./enterprise.mjs";
import { DAY, simulate, WEEK } from "./enterprise-model.mjs";
import { digest, draws } from "./enterprise-validation.mjs";
import { scores } from "./forecast.mjs";
import { adapterRevision, matchedPolicies } from "./policy-rollout.mjs";

const protocol = "review-gates-v1";
const lens = { sample: 1, identity: 1, resolution: 1 };
const policies = [2, 3].map(requireReviews => ({ kind: "review", requireReviews, postDays: WEEK / DAY }));
const rosters = ["local", "pair"];
const address = (stream, index = 0) => seedFor(1729, protocol, stream, index);
const seeds = (stream, n) => Array.from({ length: n }, (_, i) => address(stream, i));
const training = seeds("training", 4), rollout = seeds("rollout", 64);
const known = staff => ({ staff, base: 6, borrowed: 0, approvals: 1, automate: false });
const truth = staff => ({ ...known(staff), shift: 6, service: 2 });
const scenarios = mixture => draws(mixture, 32, address("prediction"));
const defaults = staff => [{ id: "default", weight: 1, config: known(staff) }];
const revision = () => adapterRevision(["review-rollout.mjs", "inference.mjs", "validation.mjs", "forecast.mjs",
  "../../public/optimization-search.js", "../../public/forecast/statistics.js", "../../public/cracktro/studies/calibrated-enterprise.json"]);

// One CI job per PR. Count outstanding gates from the complete observed
// history, including votes and CI finishes that precede the policy change.
export function reviewCounts({ events }, change) {
  const required = change?.requireReviews ?? 1;
  const daily = Array(WEEK / DAY).fill(0);
  const pending = new Map();
  let approvals = 0;
  for (const { type, at, objects, actor } of events) {
    const id = objects[0].id;
    if (type === "finish") pending.set(id, new Set());
    if (type === "approve") {
      const votes = pending.get(id);
      if (!votes || !actor || votes.has(actor)) throw new Error("Missing CI or duplicate approval");
      votes.add(actor);
      if (at >= WEEK) approvals++;
    }
    if (type === "complete") {
      const votes = pending.get(id);
      if (!votes || !actor || votes.has(actor) || votes.size < (at < WEEK ? 1 : required))
        throw new Error("Merge without sufficient distinct non-author approvals");
      pending.delete(id);
      if (at >= WEEK) daily[Math.floor((at - WEEK) / DAY)]++;
    }
  }
  return { required, daily, merges: sum(daily), approvals,
    waiting: [...pending.values()].filter(votes => votes.size < required).length };
}

export function reviewWorkload(config, seed) {
  return matchedPolicies(config, seed, lens, WEEK, policies, reviewCounts);
}

async function forecastRoster(staff, revision) {
  const design = { ...recipe.calibration, lens, seed: address("fit"), fixed: known(staff),
    parameters: { service: recipe.calibration.parameters.service,
      shift: { scope: "team", distribution: "choice", values: [4, 6, 8, 10], initial: 8 } } };
  const calibration = training.map(seed => simulate(truth(staff), seed, WEEK));
  const fit = await calibrateEnterprise({ version: 1, design, calibration }, { revision });
  if (!("posterior" in fit)) throw new Error("Expected review calibration diagnostics");
  const forecast = mixture => scenarios(mixture).map(({ config, seed }) => reviewWorkload(config, seed));
  return { staff, design, dataset: fit.dataset, partitions: fit.partitions, status: fit.status,
    attempts: fit.fit.attempts, waves: fit.history.waves.map(w => w.retained), exclusions: fit.inventory.rejected,
    posterior: fit.posterior, predictions: fit.posterior ? forecast(fit.posterior.mixture) : null,
    baseline: forecast(defaults(staff)) };
}

export async function freezeReviews() {
  const code = revision(), forecasts = [];
  for (const staff of rosters) forecasts.push(await forecastRoster(staff, code));
  const plan = { version: 1, protocol, revision: code, node: process.version, training, forecasts };
  return freeze({ fingerprint: digest(plan), plan });
}

const changes = (panel, i) => panel.map(({ arms }) => arms[i].merges - arms[0].merges);
const loss = (sample, actual) => mean(actual.map(y => scores(sample, y, 0).crps));

export function reviewResults({ staff, status, dataset, attempts, waves, exclusions, predictions, baseline }, observed) {
  const arms = [1, 2, 3].map((required, i) => {
    const rows = observed.map(r => r.arms[i]);
    const actual = changes(observed, i);
    const sample = predictions && changes(predictions, i);
    return { required, merges: mean(rows.map(r => r.merges)), approvals: mean(rows.map(r => r.approvals)),
      waiting: mean(rows.map(r => r.waiting)), daily: rows[0].daily.map((_, day) => mean(rows.map(r => r.daily[day]))),
      effect: mean(actual), interval: bootstrap(actual, address("bootstrap")),
      forecast: sample && { effect: mean(sample), interval: [.05, .95].map(q => quantile(sample, q)),
        merges: mean(predictions.map(r => r.arms[i].merges)), crps: loss(sample, actual) },
      defaultCrps: loss(changes(baseline, i), actual), zeroCrps: loss([0], actual) };
  });
  return { staff, status, dataset, attempts, waves, exclusions, arms };
}

export function scoreReviews({ plan, fingerprint }, aggregate = false) {
  if (plan?.protocol !== protocol || plan.version !== 1 || plan.node !== process.version || plan.revision !== revision() ||
      digest(plan) !== fingerprint || digest(plan.training) !== digest(training) || plan.forecasts.length !== rosters.length)
    throw new Error("Damaged or incompatible frozen review forecasts");
  const expected = scenarios(defaults(rosters[0])).map(row => row.seed);
  if (new Set([...training, ...expected, ...rollout]).size !== training.length + expected.length + rollout.length ||
      plan.forecasts.some((r, i) => r.staff !== rosters[i] || (r.status === "complete") !== !!r.predictions ||
        [r.baseline, ...(r.predictions ? [r.predictions] : [])].some(panel =>
          panel.length !== expected.length || panel.some((row, j) => row.seed !== expected[j] || row.arms.length !== 3))))
    throw new Error("Unmatched review workloads");
  const results = plan.forecasts.map(row => {
    const observed = rollout.map(seed => reviewWorkload(truth(row.staff), seed));
    return { ...reviewResults(row, observed), ...!aggregate && { observed } };
  });
  return { version: 1, protocol, source: "synthetic", fingerprint, revision: plan.revision,
    cutoff: WEEK, end: 2 * WEEK, blocks: rollout.length, results,
    limitations: ["Portfolio completions after CI proxy PR merges; review quality is not measured",
      "Rosters affect both authors and reviewers. Compare approval rules within each roster",
      "Intervals resample workloads, not fitted models. No real-world causal claim"] };
}
