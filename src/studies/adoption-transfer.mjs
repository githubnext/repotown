import { isDeepStrictEqual } from "node:util";
import { portfolio, twin } from "../engine/convergence-aggregate.js";
import { reviewTreatments } from "../engine/convergence-service.js";
import { fingerprint, measureReviews, reviewPanel, verifyReviewInputs, workingHours } from "../engine/convergence-workload.js";
import { HOUR } from "../engine/playbooks/calendar.js";
import { compareConvergence, contrasts, pairedDifference } from "./convergence.mjs";

const arms = [..."ABCD"];
const models = ["native", "twin", "portfolio"];
const metrics = {
  completed: { tolerance: .25, direction: "higher" },
  unfinishedHours: { tolerance: .25, direction: "lower" },
  waitingHours: { tolerance: 1, direction: "lower", approximation: true },
};
const byKey = (keys, get) => Object.fromEntries(keys.map(k => [k, get(k)]));

function treatment({ input, options }, record) {
  if (!record?.work || record.digest !== fingerprint(input.rows) ||
      !isDeepStrictEqual(record.calendar, input.calendar) || !isDeepStrictEqual(record.options, options) ||
      record.scheduledHours !== workingHours(input.calendar, 0, input.cutoff) * input.requested.reviewers ||
      Object.keys(options).some(k => !Number.isSafeInteger(record.exposure?.[k]) || record.exposure[k] <= 0))
    throw new Error("Unsupported native review intervention");
  const measured = measureReviews(input, input.rows, new Map(Object.entries(record.work)),
    record.scheduledHours, record.occupiedHours);
  if (measured.values.completed !== record.completed || measured.values.deliveredHours !== record.inspectionHours)
    throw new Error("Unmatched native review receipts");
  return measured;
}

function observation(panel, results) {
  const { seed, digest, rows, requested, calendar, cutoff } = panel;
  const workload = fingerprint(rows);
  const offeredHours = rows.reduce((n, r) => n + r.verificationHours, 0);
  const scheduledHours = workingHours(calendar, 0, cutoff) * requested.reviewers;
  const outcomes = byKey(models, model => {
    const result = results[model];
    if (result?.digest !== workload || !result.receipts || !result.values)
      throw new Error(`Missing or unmatched ${model} review support`);
    const { values, effective, receipts } = result;
    const measured = measureReviews(panel, rows, new Map(Object.entries(receipts)),
      scheduledHours, values.occupiedHours, model !== "portfolio");
    if (!isDeepStrictEqual(values, measured.values) || !isDeepStrictEqual(effective, measured.effective) ||
        values.requested !== requested.admissions || values.requestedHours !== offeredHours)
      throw new Error("Unmatched review opportunities or reviewer supply");
    return byKey(["started", "deliveredHours", ...Object.keys(metrics)], k => values[k]);
  });
  return { seed, arm: panel.arm, digest, workload, ...requested, offeredHours, scheduledHours, outcomes };
}

function replay({ seed, arm, config, state }) {
  const panel = reviewPanel(seed, arm);
  const evidence = JSON.parse(state?.evidence ?? "null");
  const record = evidence?.fixed;
  if (evidence?.seed !== seed || evidence.arm !== arm || (config && config.mask !== arms.indexOf(arm)) ||
      record?.mode !== "fixed" || record.digest !== panel.digest || record.workloadDigest !== panel.workloadDigest ||
      record.cutoff !== panel.cutoff || !isDeepStrictEqual(record.requested, panel.requested) ||
      !isDeepStrictEqual(record.calendar, panel.calendar) || !record.models || !record.mechanisms)
    throw new Error("Unmatched convergence treatment");
  verifyReviewInputs(panel.rows, record.rows);
  const fixed = observation(panel, record.models);
  const treatments = reviewTreatments(panel);
  const { remote, noPreparation, small } = record.mechanisms;
  treatment(treatments.remote, remote);
  treatment(treatments.noPreparation, noPreparation);
  const { travelSeconds, preparationSeconds } = record.models.native.service?.organization ?? {};
  if (![travelSeconds, preparationSeconds].every(t => Number.isFinite(t) && t >= 0) || remote.travelHours !== 0)
    throw new Error("Missing native reviewer occupation");
  const omitted = { seed, arm, legacy: fixed.outcomes.native.completed,
    travelHours: travelSeconds / HOUR, preparationHours: preparationSeconds / HOUR,
    remoteAssignments: remote.exposure.transit, remote: remote.completed,
    preparationBypasses: noPreparation.exposure.noPreparation, noPreparation: noPreparation.completed };
  if (arm === "A" || arm === "C") return { fixed, omitted };

  // B and D admit all eight heads. Keep them and the reviewer calendar fixed
  // when changing size; neither aggregate sees the native dispatch order.
  const { input } = treatments.small;
  const native = treatment(treatments.small, small);
  const seats = input.requested.reviewers;
  const resized = observation(input, { native, twin: twin(input, seats), portfolio: portfolio(input, seats) });
  return { fixed, omitted, resized };
}

function effect({ delta, ci95, decision, preferred = null }) {
  return { delta, ci95, decision, ...(preferred && { preferred }) };
}

function error({ delta, ci95, meanAbsolute, absoluteCi95, decision }) {
  return { delta, ci95, meanAbsolute, absoluteCi95, decision };
}

function endpoint({ tolerance, direction, byModel, comparisons }, observations, metric) {
  const estimates = byKey(models, model => {
    const { arms: levels, ranking, effects } = byModel[model];
    const constantArms = arms.filter(arm => {
      const sample = observations.filter(r => r.arm === arm).map(r => r.outcomes[model][metric]);
      return sample.length > 1 && new Set(sample).size === 1;
    });
    return ranking.length ? { ranking, constantArms, means: byKey(arms, a => levels[a].mean),
      effects: byKey(contrasts, c => effect(effects[c])) } : null;
  });
  const transfer = new Map();
  for (const pair of comparisons) {
    if (pair.reference !== "native") continue;
    const { candidate, rankingAgreement, classification } = pair;
    const policies = { agreement: [], reversal: [], inconclusive: [], unsupported: [] };
    for (const contrast of contrasts) {
      if (contrast === "interaction") continue;
      const a = byModel.native.effects[contrast], b = byModel[candidate].effects[contrast];
      const status = !a.nPairs || !b.nPairs ? "unsupported"
        : !a.preferred || !b.preferred ? "inconclusive"
        : a.preferred === b.preferred ? "agreement" : "reversal";
      policies[status].push(contrast);
    }
    const constant = [estimates.native, estimates[candidate]].some(e => e?.constantArms.length === arms.length);
    transfer.set(candidate, { classification, rankingAgreement, policies,
      support: !estimates[candidate] ? "unsupported" : constant ? "constant-within-arms" : "exploratory",
      errors: estimates[candidate] ? {
        levels: byKey(arms, a => error(pair.arms[a])),
        effects: byKey(contrasts, c => error(pair.effects[c])),
      } : null });
  }
  return { tolerance, direction, estimates, transfer: Object.fromEntries(transfer) };
}

function summarize(factor, observations) {
  const rows = observations.flatMap(({ seed, arm, digest, outcomes }) => models.map(model =>
    ({ seed, arm, digest, mode: "fixed", model, values: outcomes[model] })));
  const report = compareConvergence(rows, metrics);
  return { factor, observations, endpoints: byKey(Object.keys(metrics), k => endpoint(report.metrics[k], observations, k)) };
}

/** Conditional D5 comparison, not a projection of native adoption or clean delivery. */
export function transferStudy(seeds, trials) {
  if (!Array.isArray(seeds) || !seeds.length || new Set(seeds).size !== seeds.length ||
      seeds.some(seed => seed !== (seed >>> 0))) throw new Error("Expected distinct uint32 transfer seeds");
  const ordered = seeds.toSorted((a, b) => a - b);
  if (!Array.isArray(trials) || trials.length !== ordered.length * arms.length)
    throw new Error("Expected one complete convergence block per seed");
  const cells = new Map(trials.map(t => [`${t.seed}:${t.arm}`, t]));
  const matched = ordered.flatMap(seed => arms.map(arm => {
    const row = cells.get(`${seed}:${arm}`);
    if (row?.seed !== seed || row.arm !== arm) throw new Error(`Missing convergence cell ${seed}:${arm}`);
    return replay(row);
  }));
  const high = matched.filter(t => t.resized);
  const omitted = matched.map(t => t.omitted);
  return {
    status: "exploratory", seeds: ordered, boundary: "fixed-review-ready",
    unsupported: ["adoption", "implementation", "defect-generation", "testing", "clean-merges", "economic-return"],
    admissions: summarize("four-to-eight", matched.map(t => t.fixed)),
    size: summarize("mixed-to-small", high.flatMap(({ fixed, resized }) => [
      { ...fixed, arm: fixed.arm === "B" ? "A" : "C" }, resized,
    ])),
    omitted: { status: "native-only", observations: omitted, completed: byKey(["remote", "noPreparation"], k =>
      byKey(arms, arm => {
        const rows = omitted.filter(r => r.arm === arm);
        return effect(pairedDifference(rows.map(r => r[k]), rows.map(r => r.legacy),
          metrics.completed.tolerance, `transfer:${k}:${arm}`));
      })) },
  };
}
