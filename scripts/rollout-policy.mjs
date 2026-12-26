import assert from "node:assert/strict";
import { frontier, group, mean } from "../src/engine/experiment-statistics.js";
import { caoAttempt, uasAttempt } from "./empirical/recovery.mjs";
export { workload, runRollout } from "../src/engine/rollout-trial.js";

export const selector = "rollout-policy";

export function rolloutRecipe({ design, seeds, ...metadata }) {
  const policies = {}, references = {};
  for (const [service, profile] of Object.entries(design.services)) {
    const inputs = { ...design.inputs, ...profile };
    for (const [arm, policy] of Object.entries(design.arms)) {
      const name = `${service}-${arm}`;
      policies[name] = { experiment: selector, service, inputs, policy };
      if (arm !== "immediate") references[name] = `${service}-immediate`;
    }
  }
  return { ...metadata, seeds, policies, references };
}

// Inputs are local, de-identified projections. A missing receipt is not a
// negative deployment outcome, and "success" is not a routing observation.
export function releaseEvidence({ provenance, uas = null, cao = null, proposal, receipt = null,
  deployment = null, reviews = null, telemetry = null }) {
  assert(typeof provenance === "string" && provenance.trim() && proposal?.id, "Missing release provenance");
  const attempts = [uas && uasAttempt(uas), cao && caoAttempt(cao)].filter(Boolean);
  assert(attempts.length && attempts.every(a => a.repo === proposal.repo && a.run === String(proposal.run) &&
    a.number === proposal.attempt), "Mismatched workflow identity");
  const result = { provenance, attempts, proposed: proposal.id, applied: null, deployment: null,
    approvals: null, firstExposure: null, activation: null };
  if (!receipt) return result;
  assert(receipt.proposal === proposal.id && receipt.repo === proposal.repo && receipt.sha, "Unlinked applied change");
  result.applied = receipt.sha;
  if (!deployment) return result;
  const { id, sha, environment, service, version } = deployment;
  assert(id && sha === receipt.sha && deployment.repo === proposal.repo && environment && service && version,
    "Unlinked deployment");
  result.deployment = id;
  result.approvals = reviews?.filter(r => r.environment === environment && r.run === proposal.run &&
    r.attempt === proposal.attempt &&
    r.repo === proposal.repo && r.state === "approved").map(r => ({ reviewer: r.reviewer, at: r.at })) ?? null;
  for (const row of telemetry ?? []) {
    if (row.environment !== environment || row["service.name"] !== service || row["service.version"] !== version) continue;
    assert(Number.isFinite(row.at) && Number.isSafeInteger(row.requests) && row.requests >= 0, "Invalid exposure bucket");
    if (!row.requests) continue;
    result.firstExposure = Math.min(result.firstExposure ?? Infinity, row.at);
    if (row.allocation === 1) result.activation = Math.min(result.activation ?? Infinity, row.at);
  }
  return result;
}

export function pareto(means, policies) {
  const groups = group(Object.keys(means), name => policies[name].service, names => frontier(names, name => {
    const m = means[name];
    return [-m.value, m.queueHours, m.failed, m.operationalHours];
  }));
  return Object.values(groups).flat();
}

// One row per linked service/release. Split by service first; a future
// observation of a held-out service must never enter the fitting set.
export function validateRollouts(rows, heldOut, cutoff) {
  assert(Array.isArray(heldOut) && heldOut.length && Number.isFinite(cutoff), "Missing holdout design");
  const errors = { service: [], future: [] };
  const keys = new Set();
  for (const row of rows) {
    const { service, release, time, measured, predicted } = row;
    const key = JSON.stringify([service, release]);
    assert(service && release && Number.isFinite(time) && !keys.has(key), "Invalid or duplicate release");
    keys.add(key);
    const split = heldOut.includes(service) ? "service" : time >= cutoff ? "future" : null;
    if (split) errors[split].push({ measured, predicted });
  }
  return Object.fromEntries(Object.entries(errors).map(([split, group]) => [split,
    Object.fromEntries(["detectionHours", "falseAlarm", "activationHours", "affected"].map(metric => {
      const pairs = group.filter(p => Number.isFinite(p.measured[metric]) && Number.isFinite(p.predicted[metric]));
      return [metric, { n: pairs.length, missing: group.length - pairs.length,
        mae: mean(pairs.map(p => Math.abs(p.predicted[metric] - p.measured[metric]))) }];
    }))]));
}
