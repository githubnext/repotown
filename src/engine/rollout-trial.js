import { createProduction } from "./production.js";
import { fail, random } from "./util.js";
import { mean, ratio, sum } from "./experiment-statistics.js";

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

export function runRollout(seed, { inputs, policy }, workloadSeed = seed, controller = undefined) {
  const { steps, every, roster, traffic, delay, maxSize, maxValue, debtPerLine,
    laborCost, requestCost, repairCost, ...environment } = inputs;
  if (!Number.isSafeInteger(steps) || steps < 1 || steps > 10000 || !Number.isSafeInteger(every) || every < 1 ||
      ![maxSize, maxValue, debtPerLine, laborCost, requestCost, repairCost].every(n => Number.isFinite(n) && n >= 0))
    fail("Invalid rollout workload");
  if (!Object.keys(policy).every(key => ["stages", "cohort", "window", "gate", "minRequests",
    "maxError", "alpha", "adaptiveRisk", "rollbackRate"].includes(key))) fail("Policy changed an exogenous input");
  const key = `rollout:${seed}`, jobs = workload(`rollout:${workloadSeed}`, inputs);
  const sim = createProduction({ seed: key, roster, initial: { id: "base", size: 0, debt: 0, quality: 1 },
    config: { baseline: 0, traffic, delay, rollout: { ...environment, ...policy } } });
  const observed = new Map(), exposed = new Map(), activated = new Map(), recovered = new Map();
  const held = new Set(), rolled = new Set(), stopped = new Set(), incidents = new Map();
  let arrived = 0, delivered = 0, queueHours = 0, last = "base", peak = 0;
  const deliveryTimes = [];
  for (let tick = 0; tick < steps; tick++) {
    if (controller && tick % 16 === 0) {
      const s = sim.snapshot(false);
      const change = controller.choose(tick, !!s.stage || !!s.pending.emergency, s.config.rollout.compatible);
      if (change) sim.configureRelease(change);
    }
    if (jobs[arrived]?.tick === tick) sim.request(jobs[arrived++].artifact);
    sim.step();
    const s = sim.snapshot(false), { at, version, observation } = s;
    for (const row of s.telemetry.rows) if (!exposed.has(row.version)) exposed.set(row.version, at);
    if (last !== version.id) {
      const op = s.history.at(-1);
      if (op.kind === "normal") {
        if (activated.has(version.id)) fail("Duplicate activation");
        activated.set(version.id, at);
        const through = Number(version.id.slice(6));
        while (delivered < through) deliveryTimes.push(at - jobs[delivered++].tick / 4);
      }
      if (op.kind === "rollback" && activated.has(last)) rolled.add(last);
      if (!recovered.has(last)) recovered.set(last, at);
      last = version.id;
    }
    const queue = s.pending.ordinary + (s.stage?.job.count ?? 0);
    if (controller) controller.observe(tick + 1, observation?.seen, !!s.incident, queue,
      sum(s.engineers.map(e => e.operationalHours)), s.metrics.rollbacks + s.rollout.aborted);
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
    ...(controller && { policyTrace: controller.trace() }),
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
