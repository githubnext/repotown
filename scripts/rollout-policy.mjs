import assert from "node:assert/strict";
import { createProduction } from "../src/engine/production.js";
import { random } from "../src/engine/util.js";
import { mean, ratio, sum } from "./policy/statistics.mjs";
import { caoAttempt, uasAttempt } from "./empirical/recovery.mjs";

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

// Applied builds are cumulative. Their properties, arrival times and error
// tickets depend on the workload, never on which builds get admitted.
export function workload(seed, inputs) {
  const rng = random(`${seed}:artifacts`);
  const jobs = [];
  let debt = 0;
  for (let tick = 0; tick < inputs.steps; tick += inputs.every) {
    const size = 1 + Math.floor(rng() * inputs.maxSize);
    debt += Math.round(size * inputs.debtPerLine);
    jobs.push({ tick, value: 1 + Math.floor(rng() * inputs.maxValue),
      artifact: { id: `build-${jobs.length + 1}`, quality: 1, debt: Math.min(1, debt / 600), size } });
  }
  return jobs;
}

export function runRollout(seed, { inputs, policy }) {
  const { steps, every, roster, traffic, delay, maxSize, maxValue, debtPerLine,
    laborCost, requestCost, repairCost, ...environment } = inputs;
  assert(Number.isSafeInteger(steps) && steps > 0 && steps <= 10000 && Number.isSafeInteger(every) && every > 0);
  assert([maxSize, maxValue, debtPerLine, laborCost, requestCost, repairCost].every(n => Number.isFinite(n) && n >= 0));
  assert(Object.keys(policy).every(key => ["stages", "cohort", "window", "gate", "minRequests",
    "maxError", "alpha", "adaptiveRisk", "rollbackRate"].includes(key)), "Policy changed an exogenous input");
  const key = `rollout:${seed}`, jobs = workload(key, inputs);
  const sim = createProduction({ seed: key, roster, initial: { id: "base", size: 0, debt: 0, quality: 1 },
    config: { baseline: 0, traffic, delay, rollout: { ...environment, ...policy } } });
  const observed = new Map(), exposed = new Map(), activated = new Map(), recovered = new Map();
  const held = new Set(), rolled = new Set(), stopped = new Set(), incidents = new Map();
  let arrived = 0, delivered = 0, queueHours = 0, last = "base", peak = 0;
  const deliveryTimes = [];
  for (let tick = 0; tick < steps; tick++) {
    if (jobs[arrived]?.tick === tick) sim.request(jobs[arrived++].artifact);
    sim.step();
    const s = sim.snapshot(false), { at, version, observation } = s;
    for (const row of s.telemetry.rows) if (!exposed.has(row.version)) exposed.set(row.version, at);
    if (last !== version.id) {
      const op = s.history.at(-1);
      if (op.kind === "normal") {
        assert(!activated.has(version.id));
        activated.set(version.id, at);
        const through = Number(version.id.slice(6));
        while (delivered < through) deliveryTimes.push(at - jobs[delivered++].tick / 4);
      }
      if (op.kind === "rollback" && activated.has(last)) rolled.add(last);
      if (!recovered.has(last)) recovered.set(last, at);
      last = version.id;
    }
    const queue = s.pending.ordinary + (s.stage?.job.count ?? 0);
    queueHours += queue / 4;
    peak = Math.max(peak, queue);
    if (s.incident) incidents.set(s.incident.id, s.incident);
    if (observation?.symptoms.length) for (const row of observation.seen.rows)
      if (row.failed && !observed.has(row.version)) observed.set(row.version, at);
    for (let i = s.decisions.length - 1; i >= 0 && s.decisions[i].at === at; i--) {
      const d = s.decisions[i];
      if (d.decision === "abort") stopped.add(d.id);
      if (d.decision === "hold" && d.reason !== "approval") held.add(d.id);
      if (["abort", "rollback"].includes(d.decision) && !observed.has(d.id)) observed.set(d.id, at);
    }
  }
  // Privileged labels are joined only after stopping the production clock.
  const s = sim.snapshot(false), truth = sim.truth(), bad = new Set(truth.regressions);
  const releases = jobs.filter(j => exposed.has(j.artifact.id));
  const regressed = releases.filter(j => bad.has(j.artifact.id));
  const detected = regressed.filter(j => observed.has(j.artifact.id));
  const healthy = releases.filter(j => !bad.has(j.artifact.id));
  const alarms = healthy.filter(j => observed.has(j.artifact.id));
  const falseCount = set => [...set].filter(id => !bad.has(id)).length;
  const pages = [...incidents.values()], labor = sum(s.engineers.map(e => e.operationalHours));
  const rework = stopped.size + s.metrics.fixes + s.metrics.rollbacks;
  const failed = regressed.filter(j => activated.has(j.artifact.id));
  const restored = failed.filter(j => recovered.has(j.artifact.id));
  return {
    arrivals: arrived, objectives: delivered, value: sum(jobs.slice(0, delivered).map(j => j.value)),
    objectiveHours: mean(deliveryTimes),
    exposed: releases.length, activations: activated.size, frequency: s.delivery.frequencyPerDay,
    firstHours: mean(releases.map(j => exposed.get(j.artifact.id) - j.tick / 4)),
    activationHours: mean(jobs.filter(j => activated.has(j.artifact.id)).map(j => activated.get(j.artifact.id) - j.tick / 4)),
    requests: s.metrics.requests, failed: s.metrics.failed, affected: truth.affectedRequests, sharedSteps: truth.sharedSteps,
    regressionExposures: regressed.length, detection: ratio(detected.length, regressed.length),
    detectionHours: mean(detected.map(j => observed.get(j.artifact.id) - exposed.get(j.artifact.id))),
    intercepted: ratio(regressed.filter(j => stopped.has(j.artifact.id)).length, regressed.length),
    falseAlarm: ratio(alarms.length, healthy.length), falseHolds: falseCount(held), falseAborts: falseCount(stopped),
    falseRollbacks: falseCount(rolled), rollbacks: s.metrics.rollbacks, failedDeployments: failed.length,
    recoveryHours: mean(restored.map(j => recovered.get(j.artifact.id) - activated.get(j.artifact.id))),
    unrecovered: failed.length - restored.length, incidents: pages.length, unresolved: Number(!!s.incident),
    critical: pages.filter(p => p.severities.some(v => v.severity === "critical")).length,
    major: pages.filter(p => p.severities.some(v => v.severity === "major") &&
      !p.severities.some(v => v.severity === "critical")).length,
    incidentHours: mean(pages.filter(p => p.resolved).map(p => p.resolved - p.detected)),
    interruptions: sum(s.engineers.map(e => e.contextSwitches)), approvals: s.rollout.approvals,
    approvalHours: s.rollout.approvalHours, operationalHours: labor, queueHours, peak, backlog: arrived - delivered,
    rework, debtMinutes: s.version.debt * 600, cost: labor * laborCost + s.metrics.failed * requestCost + rework * repairCost,
  };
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
  const loss = m => [-m.value, m.queueHours, m.failed, m.operationalHours];
  return Object.keys(means).filter(a => !Object.keys(means).some(b => {
    if (policies[a].service !== policies[b].service) return false;
    const x = loss(means[a]), y = loss(means[b]);
    return x.every((v, i) => v >= y[i]) && x.some((v, i) => v > y[i]);
  }));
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
