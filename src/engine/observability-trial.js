import { createProduction } from "./production.js";
import { createArchitecture } from "./software/graph.js";
import { exposure } from "./software/exposure.js";
import { whole } from "./playbooks/manifest.js";
import { oneOf, random } from "./util.js";

const policies = {
  minimal: { resolution: 4, logs: false, traces: false, head: 0, tail: 0, capacity: 8, metricTTL: 16 },
  comprehensive: { head: 1, tail: 16, errorsOnly: false, capacity: 5000, replicas: 3, queue: 20000,
    cardinality: 256, metricTTL: 2880, traceTTL: 2880, logTTL: 2880, agent: true },
  targeted: { head: .01, tail: 2, capacity: 128, metricTTL: 32, traceTTL: 8, logTTL: 12 },
};

function dependency() {
  const config = { components: [{ id: "gateway", kind: "service" }, { id: "index", kind: "service" }],
    behavioral: [{ from: "gateway", to: "index", kind: "request", probability: 1 }],
    routes: [{ component: "gateway", cohort: "all", share: 1 }] };
  const graph = createArchitecture(config);
  graph.faults.push({ component: "index", probability: .08 });
  return exposure(graph, config);
}

// Only the supervisor owns the recipe, private measurements and clock. Training
// and both study hosts use the very same release, traffic and response loop.
export function startObservation({ seed = 101, policy = "targeted", mode = "closed", scenario = 0, reduced = false,
  overrides = {}, roster = ["ada", "bea"] } = {}) {
  oneOf(policy, Object.keys(policies), "observation policy");
  oneOf(mode, ["passive", "closed", "manual"], "observation mode");
  whole(scenario, 0, 6, "incident");
  const initial = { id: "v1", quality: 1, debt: 0, size: 0 };
  const rollout = { regressionChance: 1, faultCohort: "batch", batchShare: .04, severity: .8 };
  const settings = {};
  switch (scenario) {
    case 1: Object.assign(rollout, { batchShare: .5, severity: .004 }); break;
    case 2:
      rollout.regressionChance = 0;
      Object.assign(settings, { propagation: 0, capacity: Math.max(policies[policy].capacity, 500),
        queue: Math.max(policies[policy].queue ?? 512, 2000) });
      break;
    case 3: Object.assign(settings, { dimensions: 500, queue: Math.max(3000, policies[policy].queue ?? 0) }); break;
    case 4: rollout.batchShare = .1; break;
    case 5:
      Object.assign(rollout, { regressionChance: 0, sharedChance: .65, sharedSteps: 1, sharedSeverity: 1 });
      Object.assign(settings, { queue: 8000, capacity: 4000 });
      break;
    case 6: Object.assign(rollout, { stages: [.25], gate: "manual", cohort: "batch", window: 32 }); break;
  }
  const observability = { ...policies[policy], ...settings, ...overrides, reduced,
    passive: mode === "passive", automation: mode === "closed" };
  const runtime = createProduction({ seed, initial, roster, journal: false, config: { baseline: 0, delay: 1, rollout, observability } });
  const demand = random(`${seed}:observability:workload`);
  let steps = 0, onset = null, detection = null, diagnosis = null, recovery = null, correct = null, wrong = 0;
  let coverage = 0, freshness = 0, observed = 0, pages = 0, valid = 0, impact = 0, failures = 0;
  let traces = 0, complete = 0, captured = 0;
  const seen = new Set(), bad = new Set();
  const cause = scenario === 2 || scenario === 5 ? "dependency" : "regression";
  function step() {
    steps++;
    if (steps === 5) runtime.request({ ...initial, id: "v2", size: 240, ...(scenario === 2 && { architecture: dependency() }) });
    if (scenario === 4 && [9, 16].includes(steps))
      runtime.observe({ action: "configure", policy: { offline: steps === 9 } });
    const n = 800 + Math.floor(demand() * 201);
    runtime.load(n, 1000);
    const { telemetry } = runtime.step();
    const s = runtime.snapshot(false), { otel, at } = s;
    if (telemetry.failed) {
      onset ??= at;
      failures++;
      bad.add(at);
      if (detection == null) impact += telemetry.failed;
    } else if (onset && recovery === null && (s.metrics.rollbacks || s.rollout.aborted ||
      scenario === 5 && !bad.has(at - .25))) recovery = at;
    if (s.observation?.seen.requests) {
      const row = s.observation.seen;
      coverage += (row.at - row.start) * 4;
      freshness += at - row.at;
      observed++;
    }
    for (const alert of s.alerts) if (alert.page && alert.detected === at) {
      pages++;
      if ([...bad].some(t => t > alert.start && t <= alert.end)) { detection ??= at; valid++; }
    }
    for (const row of otel.knowledge) if (row.at === at) {
      if (row.action === "diagnose" && onset !== null && !row.outcome) {
        diagnosis ??= at;
        const evidence = [...otel.metrics, ...otel.logs, ...otel.spans].filter(r => row.evidence.includes(r.id) &&
          r.at >= onset && (r.failed || r.error || r.severityText === "ERROR"));
        correct = Number(row.hypothesis === cause && evidence.some(r => scenario === 2 ? r.service === "index" :
          scenario === 5 || r.version === "v2"));
      }
      if (row.action === "declare" && telemetry.failed) wrong += 15;
      if (["mitigate", "rollback"].includes(row.action) && !row.outcome &&
          (row.action === "rollback") === (scenario === 5)) wrong += 15;
    }
    for (const span of otel.spans) if (!seen.has(span.id)) {
      seen.add(span.id);
      if (!span.parentSpanId) {
        traces++;
        if (!span.broken && !otel.spans.some(r => r.at === span.at && r.broken)) complete++;
      }
      if (span.error && bad.has(span.at)) captured++;
    }
    return s;
  }
  function grade() {
    const { metrics, otel } = runtime.snapshot(false);
    const truth = runtime.truth().metrics;
    const latency = time => time === null || onset === null ? null : time - onset;
    return { detectionHours: latency(detection), diagnosisHours: latency(diagnosis), recoveryHours: latency(recovery),
      accuracy: correct, coverage: coverage / steps, freshnessHours: observed ? freshness / observed : null,
      precision: pages ? valid / pages : null, recall: onset === null ? null : Number(detection !== null), pages,
      completeness: traces ? complete / traces : null, rareCapture: failures ? Number(captured > 0) : null,
      actualError: truth.failed / truth.requests, observedError: metrics.requests ? metrics.failed / metrics.requests : null,
      impactBeforeDetection: impact, failed: truth.failed, requests: truth.requests, spend: otel.cost.total,
      engineeringHours: otel.cost.hours, incorrectCost: wrong, value: -(truth.failed + wrong + otel.cost.total),
      rollbacks: metrics.rollbacks, decisions: otel.knowledge.length };
  }
  return { step, grade, snapshot: () => runtime.snapshot(), observe: runtime.observe, truth: runtime.truth };
}

/** @param {Parameters<typeof startObservation>[0] & { steps?: number }} [input] */
export function observationTrial(input = {}) {
  const { steps = 32, reduced = true, ...options } = input;
  whole(steps, 1, 2880, "observation horizon");
  const trial = startObservation({ ...options, reduced });
  for (let i = 0; i < steps; i++) trial.step();
  return trial.grade();
}
