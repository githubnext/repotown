import { fail, oneOf } from "../util.js";
import { fields, whole } from "./manifest.js";

const defaults = {
  stages: [], cohort: "all", window: 4, gate: "fixed", minRequests: 1, maxError: .05,
  alpha: .05, adaptiveRisk: null, approvalSteps: 1, rollbackRate: null, rollbackSteps: 1,
  compatible: true, batchShare: .1, regressionChance: 0, severity: .5, faultCohort: "all",
  sharedChance: 0, sharedSteps: 4, sharedSeverity: 1, loss: 0, noise: 0,
};

export function defineRollout(input) {
  fields(input, [...Object.keys(defaults), "degradation"], "rollout");
  const r = { ...defaults, ...input };
  if (r.degradation !== undefined) {
    fields(r.degradation, ["tick", "chance"], "dependency degradation");
    whole(r.degradation.tick, 1, 10000, "degradation tick");
    const p = r.degradation.chance;
    if (!Number.isFinite(p) || p < 0 || p > 1) fail("Invalid dependency degradation");
  }
  if (!Array.isArray(r.stages) || r.stages.length > 12 ||
      r.stages.some((n, i) => !Number.isFinite(n) || n <= (r.stages[i - 1] ?? 0) || n >= 1))
    fail("Expected increasing fractional rollout stages before full activation");
  r.stages = [...r.stages];
  oneOf(r.gate, ["fixed", "evidence", "human", "manual", "sequential"], "rollout gate");
  for (const key of ["cohort", "faultCohort"]) oneOf(r[key], ["standard", "batch", "all"], key);
  for (const key of ["window", "approvalSteps", "rollbackSteps", "sharedSteps"]) whole(r[key], 1, 2880, key);
  whole(r.minRequests, 1, 1e9, "minRequests");
  for (const key of ["maxError", "alpha", "adaptiveRisk", "rollbackRate", "batchShare", "regressionChance",
    "severity", "sharedChance", "sharedSeverity", "loss", "noise"]) {
    if (r[key] === null && (key === "adaptiveRisk" || key === "rollbackRate")) continue;
    if (!Number.isFinite(r[key]) || r[key] < 0 || r[key] > 1) fail(`Invalid rollout ${key}`);
  }
  if (!r.alpha || r.alpha === 1 || typeof r.compatible !== "boolean" ||
      r.adaptiveRisk !== null && ["human", "manual"].includes(r.gate) ||
      !r.stages.length && r.gate !== "fixed") fail("Invalid rollout gate configuration");
  return r;
}

export function startStage(job, index, at, r) {
  return { job, index, fraction: r.stages[index], at, batches: 0, requests: 0, failed: 0,
    matched: 0, excess: 0, wealth: 1, pBound: 1, approval: 0, ready: false, reason: "observing" };
}

// One bet per interval, NOT per request. Under conditional exchangeability of
// the matched arms (including ties), the sign is fair even within a storm.
export function monitor(wealth, difference) {
  return wealth * (1 + .8 * Math.sign(difference));
}

// Only a delivered batch crosses this boundary. Never read current service
// health, the release ticket, undelivered samples or incident attribution.
export function evaluateStage(stage, seen, r) {
  if (seen.at < stage.at || seen.candidate !== stage.job.candidate.id) return;
  stage.batches++;
  let difference = 0;
  for (const row of seen.rows) {
    if (row.version === seen.candidate) {
      stage.requests += row.requests;
      stage.failed += row.failed;
      stage.matched += row.matched;
      difference += row.matchedFailed;
    } else difference -= row.matchedFailed;
  }
  stage.excess += difference;
  stage.wealth = Math.min(Number.MAX_VALUE, monitor(stage.wealth, difference));
  stage.pBound = Math.min(stage.pBound, r.stages.length / stage.wealth);
  if (r.gate === "sequential" && stage.wealth >= r.stages.length / r.alpha) return "sequential alarm";
  if (stage.batches < r.window) return;
  if (stage.requests < r.minRequests || r.gate !== "fixed" && stage.matched < r.minRequests)
    return "insufficient traffic";
  if (r.gate !== "sequential" && (r.gate === "fixed" ? stage.failed / stage.requests :
    stage.excess / stage.matched) > r.maxError) return "error limit";
  return "pass";
}
